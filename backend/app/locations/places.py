"""Address search for delivery, through Google Places (API "New").

Called only from our server, so the key never reaches a phone. A search is one
"session": the autocomplete calls and the final details call share a session
token, which Google bills as a single lookup.

Outside production with no key set, a small built-in list of Lagos places
answers instead, so the app and the tests work without Google.
"""

import uuid

import httpx
from fastapi import HTTPException, status

from app.core.config import settings

AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete"
DETAILS_URL = "https://places.googleapis.com/v1/places/{id}"

# Results are favoured (not limited) to the area around the market being ordered from; with no market they are
# simply restricted to Nigeria. (Google caps a bias circle at 50 km.)
BIAS_RADIUS_M = 50000.0


def _bias(near: tuple[float, float] | None) -> dict | None:
    if near is None:
        return None
    return {"circle": {"center": {"latitude": near[0], "longitude": near[1]}, "radius": BIAS_RADIUS_M}}

# Tests swap this for httpx.MockTransport.
_transport: httpx.AsyncBaseTransport | None = None

_STUBS = [
    # Lagos
    ("Mile 12 Market, Ikorodu Road, Lagos", 6.5994, 3.3921),
    ("Allen Avenue, Ikeja, Lagos", 6.6018, 3.3515),
    ("Ikeja City Mall, Obafemi Awolowo Way, Ikeja", 6.6143, 3.3587),
    ("Lekki Phase 1, Lagos", 6.4474, 3.4723),
    ("Yaba Tech, Herbert Macaulay Way, Yaba", 6.5158, 3.3711),
    ("Surulere, Adeniran Ogunsanya Street, Lagos", 6.4969, 3.3556),
    ("Victoria Island, Adetokunbo Ademola Street, Lagos", 6.4281, 3.4219),
    ("Balogun Market, Lagos Island", 6.4550, 3.3841),
    ("Ajah, Lekki-Epe Expressway, Lagos", 6.4698, 3.5852),
    # Abuja
    ("Wuse Market, Wuse Zone 5, Abuja", 9.0645, 7.4833),
    ("Wuse 2, Abuja", 9.0765, 7.4698),
    ("Garki Market, Garki Area 1, Abuja", 9.0372, 7.4896),
    ("Maitama District, Abuja", 9.0914, 7.4947),
    ("Jabi Lake Mall, Jabi, Abuja", 9.0690, 7.4260),
    ("Gwarinpa Estate, Abuja", 9.1108, 7.4018),
    ("Asokoro District, Abuja", 9.0386, 7.5295),
    ("Utako Market, Utako, Abuja", 9.0654, 7.4381),
    ("Kubwa, Abuja", 9.1556, 7.3253),
    ("Lugbe, Abuja", 8.9686, 7.3718),
    # Ibadan
    ("Bodija Market, Ibadan", 7.4356, 3.9147),
    ("Ring Road, Ibadan", 7.3586, 3.8654),
    ("Dugbe Market, Ibadan", 7.3938, 3.8858),
]


def _use_stub() -> bool:
    return not settings.google_maps_api_key and settings.environment != "production"


def _unavailable() -> HTTPException:
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Address search isn't available right now. Type your address instead.")


def _distance_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    # Rough (equirectangular) distance: only used to order a handful of stub results.
    dy, dx = (a[0] - b[0]) * 111.0, (a[1] - b[1]) * 111.0 * 0.99
    return (dx * dx + dy * dy) ** 0.5


def _stub_matches(q: str, near: tuple[float, float] | None) -> list[int]:
    """Indices of stub places matching every word of `q` (word starts count: "wus mar" finds Wuse Market), nearest first."""
    words = q.lower().replace(",", " ").split()
    hits = []
    for i, (address, lat, lng) in enumerate(_STUBS):
        hay = address.lower().replace(",", " ").split()
        if all(any(h.startswith(w) or w in h for h in hay) for w in words):
            hits.append((_distance_km(near, (lat, lng)) if near else i, i))
    return [i for _, i in sorted(hits)]


async def search(query: str, session: str, near: tuple[float, float] | None = None) -> list[dict]:
    q = query.strip()
    if len(q) < 3:
        return []
    if _use_stub():
        return [
            {"place_id": f"stub:{i}", "title": _STUBS[i][0].split(",")[0], "subtitle": ", ".join(_STUBS[i][0].split(",")[1:]).strip()}
            for i in _stub_matches(q, near)
        ][:5]
    if not settings.google_maps_api_key:
        raise _unavailable()
    body = {"input": q, "sessionToken": session, "languageCode": "en", "includedRegionCodes": ["ng"]}
    if near is not None:
        body["origin"] = {"latitude": near[0], "longitude": near[1]}      # also gives each suggestion a distance
        body["locationBias"] = _bias(near)
    try:
        async with httpx.AsyncClient(timeout=8.0, transport=_transport) as client:
            r = await client.post(AUTOCOMPLETE_URL, json=body, headers={"X-Goog-Api-Key": settings.google_maps_api_key})
        r.raise_for_status()
    except httpx.HTTPError:
        raise _unavailable()
    out = []
    for s in r.json().get("suggestions", []):
        p = s.get("placePrediction")
        if not p:
            continue
        fmt = p.get("structuredFormat", {})
        out.append({
            "place_id": p["placeId"],
            "title": fmt.get("mainText", {}).get("text") or p.get("text", {}).get("text", ""),
            "subtitle": fmt.get("secondaryText", {}).get("text", ""),
        })
    return out[:5]


GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"


async def reverse(lat: float, lng: float) -> dict:
    """The address nearest a dropped pin. Best effort: the pin is what matters, the text is a convenience."""
    if _use_stub():
        i = min(range(len(_STUBS)), key=lambda k: _distance_km((lat, lng), (_STUBS[k][1], _STUBS[k][2])))
        near_enough = _distance_km((lat, lng), (_STUBS[i][1], _STUBS[i][2])) <= 15
        return {"address": _STUBS[i][0] if near_enough else None}
    if not settings.google_maps_api_key:
        raise _unavailable()
    try:
        async with httpx.AsyncClient(timeout=8.0, transport=_transport) as client:
            r = await client.get(GEOCODE_URL, params={"latlng": f"{lat},{lng}", "language": "en", "key": settings.google_maps_api_key})
        r.raise_for_status()
    except httpx.HTTPError:
        raise _unavailable()
    results = r.json().get("results") or []
    return {"address": results[0].get("formatted_address") if results else None}


async def details(place_id: str, session: str) -> dict:
    if _use_stub():
        try:
            address, lat, lng = _STUBS[int(place_id.removeprefix("stub:"))]
        except (ValueError, IndexError):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Place not found")
        return {"place_id": place_id, "address": address, "latitude": lat, "longitude": lng}
    if not settings.google_maps_api_key:
        raise _unavailable()
    try:
        async with httpx.AsyncClient(timeout=8.0, transport=_transport) as client:
            r = await client.get(
                DETAILS_URL.format(id=place_id),
                params={"sessionToken": session},
                headers={"X-Goog-Api-Key": settings.google_maps_api_key,
                         "X-Goog-FieldMask": "id,formattedAddress,location"},
            )
        if r.status_code == 404:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Place not found")
        r.raise_for_status()
    except httpx.HTTPError:
        raise _unavailable()
    d = r.json()
    loc = d.get("location") or {}
    if "latitude" not in loc or "longitude" not in loc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That place has no location")
    return {"place_id": d.get("id", place_id), "address": d.get("formattedAddress", ""),
            "latitude": loc["latitude"], "longitude": loc["longitude"]}
