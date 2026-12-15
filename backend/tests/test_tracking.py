"""Live tracking: the rider's position every few seconds, and Google's live-traffic route, only for the order's
own customer and only while it's out for delivery."""

import json
import uuid

import httpx
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.locations import roads
from tests.conftest import make_rider
from tests.test_rider_jobs import _ready_order

DOOR = (6.6018, 3.3515)


async def _out_for_delivery(client, db_session_factory, monkeypatch):
    """An order the hub has just handed to a rider, with a delivery pin. Returns (oid, customer_h, rider_h)."""
    from app.orders.models import Order

    oid, market_id, _, customer_h, hub_h = await _ready_order(client, db_session_factory, monkeypatch)
    async with db_session_factory() as s:
        order = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        order.dropoff_latitude, order.dropoff_longitude = DOOR
        await s.commit()
    rider_h = await make_rider(client, db_session_factory, market_id, phone="+2348066600001")
    code = (await client.post(f"/riders/jobs/{oid}/claim", headers=rider_h)).json()["pickup_code"]
    assert (await client.post(f"/hubs/orders/{oid}/handover", headers=hub_h, json={"code": code})).status_code == 200
    return oid, customer_h, rider_h


@pytest.mark.asyncio
async def test_customer_sees_the_rider_live_with_googles_route(client, db_session_factory, monkeypatch):
    oid, customer_h, rider_h = await _out_for_delivery(client, db_session_factory, monkeypatch)
    monkeypatch.setattr(settings, "google_maps_api_key", "test-key")
    calls = []

    def google(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        assert request.headers["X-Goog-FieldMask"].startswith("routes.duration")
        # A straight two-point line from where the rider is to the door.
        o = calls[-1]["origin"]["location"]["latLng"]
        line = _encode([(o["latitude"], o["longitude"]), DOOR])
        return httpx.Response(200, json={"routes": [{"duration": "600s", "distanceMeters": 4200,
                                                     "polyline": {"encodedPolyline": line}}]})

    monkeypatch.setattr(roads, "_transport", httpx.MockTransport(google))

    # No position yet: live, but nothing to draw.
    t = (await client.get(f"/orders/{oid}/tracking", headers=customer_h)).json()
    assert t["live"] and t["rider"] is None and t["route"] is None and calls == []

    send = lambda lat, lng: client.post("/activity/location", headers=rider_h, json={"latitude": lat, "longitude": lng, "heading": 90})  # noqa: E731
    assert (await send(6.6100, 3.3600)).status_code == 204
    t = (await client.get(f"/orders/{oid}/tracking", headers=customer_h)).json()
    assert t["rider"]["latitude"] == 6.6100 and t["rider"]["heading"] == 90 and not t["rider"]["stale"]
    assert t["route"]["distance_m"] == 4200 and t["route"]["eta_at"] and len(calls) == 1

    # A few metres along the same road a moment later: the dot moves, Google isn't asked again.
    await send(6.6099, 3.3599)
    t = (await client.get(f"/orders/{oid}/tracking", headers=customer_h)).json()
    assert t["rider"]["latitude"] == 6.6099 and len(calls) == 1

    # Way off the route: Google is asked straight away.
    await send(6.6300, 3.3000)
    await client.get(f"/orders/{oid}/tracking", headers=customer_h)
    assert len(calls) == 2

    # Nobody else can watch it (the rider included: it's the customer's view).
    assert (await client.get(f"/orders/{oid}/tracking", headers=rider_h)).status_code == 404


@pytest.mark.asyncio
async def test_tracking_stops_and_forgets_once_delivered(client, db_session_factory, monkeypatch):
    from app.orders.models import Order

    oid, customer_h, rider_h = await _out_for_delivery(client, db_session_factory, monkeypatch)
    await client.post("/activity/location", headers=rider_h, json={"latitude": 6.61, "longitude": 3.36})
    async with db_session_factory() as s:
        pin = (await s.execute(select(Order.handover_code).where(Order.id == uuid.UUID(oid)))).scalar_one()
    assert (await client.post(f"/riders/jobs/{oid}/deliver", headers=rider_h, json={"code": pin})).status_code == 200

    t = (await client.get(f"/orders/{oid}/tracking", headers=customer_h)).json()
    assert t["live"] is False and "rider" not in t
    async with db_session_factory() as s:
        order = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        assert order.rider_latitude is None and order.route_polyline is None
    # Positions sent after delivery aren't kept on the order.
    await client.post("/activity/location", headers=rider_h, json={"latitude": 6.62, "longitude": 3.37})
    async with db_session_factory() as s:
        assert (await s.execute(select(Order.rider_latitude).where(Order.id == uuid.UUID(oid)))).scalar_one() is None


def _encode(points):
    """Google's polyline encoding (the inverse of roads.decode_polyline), for building fake answers."""
    out, plat, plng = [], 0, 0
    for lat, lng in points:
        for v, prev in ((round(lat * 1e5), plat), (round(lng * 1e5), plng)):
            d = v - prev
            d = ~(d << 1) if d < 0 else d << 1
            while d >= 0x20:
                out.append(chr((0x20 | (d & 0x1F)) + 63))
                d >>= 5
            out.append(chr(d + 63))
        plat, plng = round(lat * 1e5), round(lng * 1e5)
    return "".join(out)


def test_polyline_round_trip():
    pts = [(6.5994, 3.3921), (6.6018, 3.3515), (6.4474, 3.4723)]
    assert roads.decode_polyline(_encode(pts)) == pts
