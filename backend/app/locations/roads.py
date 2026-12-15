"""Road distance from a market to a delivery pin, through Google's Routes API.

Called only from our server, so the key never reaches a phone. Distance only: the route is asked for without live
traffic (Google's cheaper "Essentials" request), because the fee depends on how far the roads are, not on today's
traffic. Answers are remembered for a day per pin (rounded to about 11 m), so a customer nudging the pin, then
placing the order, costs one request, not several.

Returns None when there's no key or Google doesn't answer; the caller then falls back to the straight-line distance.
"""

import logging
import time

import httpx

from app.core.config import settings

log = logging.getLogger(__name__)

ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
_CACHE_SECONDS = 24 * 3600
_CACHE_MAX = 5000

# Tests swap this for httpx.MockTransport.
_transport: httpx.AsyncBaseTransport | None = None
_cache: dict[tuple[float, float, float, float], tuple[float, float]] = {}


def _key(o: tuple[float, float], d: tuple[float, float]) -> tuple[float, float, float, float]:
    return (round(o[0], 4), round(o[1], 4), round(d[0], 4), round(d[1], 4))


def _point(p: tuple[float, float]) -> dict:
    return {"location": {"latLng": {"latitude": p[0], "longitude": p[1]}}}


async def road_km(origin: tuple[float, float], dest: tuple[float, float]) -> float | None:
    """Driving distance in km along the roads, or None if Google can't tell us."""
    if not settings.google_maps_api_key:
        return None
    key = _key(origin, dest)
    hit = _cache.get(key)
    now = time.monotonic()
    if hit is not None and now - hit[1] < _CACHE_SECONDS:
        return hit[0]

    body = {
        "origin": _point(origin),
        "destination": _point(dest),
        "travelMode": "DRIVE",
        "routingPreference": "TRAFFIC_UNAWARE",
    }
    headers = {"X-Goog-Api-Key": settings.google_maps_api_key, "X-Goog-FieldMask": "routes.distanceMeters"}
    try:
        async with httpx.AsyncClient(timeout=6.0, transport=_transport) as client:
            r = await client.post(ROUTES_URL, json=body, headers=headers)
        r.raise_for_status()
        routes = r.json().get("routes") or []
        meters = routes[0].get("distanceMeters") if routes else None
    except (httpx.HTTPError, ValueError) as e:
        log.warning("Routes API distance failed: %s", e)
        return None
    if meters is None:
        return None   # Google found no road route (an island pin, say): fall back rather than refuse.

    km = meters / 1000.0
    if len(_cache) >= _CACHE_MAX:
        _cache.clear()
    _cache[key] = (km, now)
    return km


async def live_route(origin: tuple[float, float], dest: tuple[float, float]) -> dict | None:
    """The road route from where the rider is now to the customer's door, with live traffic: the encoded polyline
    to draw, the distance, and how many seconds Google expects it to take right now. Not cached here: the caller
    (tracking/service.py) decides how often to ask, because each request is billed. None if Google can't say."""
    if not settings.google_maps_api_key:
        return None
    body = {
        "origin": _point(origin),
        "destination": _point(dest),
        "travelMode": "DRIVE",
        "routingPreference": "TRAFFIC_AWARE",
    }
    headers = {
        "X-Goog-Api-Key": settings.google_maps_api_key,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
    }
    try:
        async with httpx.AsyncClient(timeout=6.0, transport=_transport) as client:
            r = await client.post(ROUTES_URL, json=body, headers=headers)
        r.raise_for_status()
        routes = r.json().get("routes") or []
        if not routes:
            return None
        route = routes[0]
        seconds = round(float(str(route.get("duration", "0s")).rstrip("s") or 0))   # Google sends "754s"
        return {
            "polyline": (route.get("polyline") or {}).get("encodedPolyline"),
            "distance_m": int(route.get("distanceMeters") or 0),
            "duration_s": seconds,
        }
    except (httpx.HTTPError, ValueError, KeyError) as e:
        log.warning("Routes API live route failed: %s", e)
        return None


def decode_polyline(encoded: str) -> list[tuple[float, float]]:
    """Google's encoded polyline -> [(lat, lng), ...]."""
    points, index, lat, lng = [], 0, 0, 0
    while index < len(encoded):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += delta
            else:
                lng += delta
        points.append((lat / 1e5, lng / 1e5))
    return points
