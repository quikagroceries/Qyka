"""Checking a purchase photo (the receipt for a payment to a stall) on the server, not just on the agent's phone.

Two kinds of rule, on purpose:

* Hard (the photo is refused, 422): it was uploaded during this shopping trip (Cloudinary stamps the upload time
  in the link itself, so the phone can't fake it) and it isn't already the receipt for another payment. An honest
  agent never meets these: the app always takes a new photo with the camera.
* Soft (recorded and flagged, never blocking): where it was taken. Inside the market's walked edges (or, before the
  market is walked, within 1 km of its map point) is fine; outside, with a faked location, or with no location at
  all is kept on the payment and admins are told. Money is never held up by this: a weak signal in a crowded
  market must not stop an agent paying a stall (see pay_vendor).
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.activity import recorder
from app.core.media import uploaded_at
from app.jit.models import VendorTransfer
from app.markets import perimeter
from app.markets.models import Market, MarketOutline
from app.notifications import service as notif_service
from app.orders.models import Order

INSIDE = "inside"
OUTSIDE = "outside"
NO_LOCATION = "no_location"
FAKED = "faked"
VAGUE = "vague"
# What's flagged to admins.
FLAGGED = {OUTSIDE, NO_LOCATION, FAKED}

# Before the market has been walked: this close to its map point counts as there (the point was looked up from
# the market's name, so it's generous; it still catches a photo taken at home across the city).
NEAR_PIN_M = 1000
# The phone's and Cloudinary's clocks, and the order's start, can differ a little.
CLOCK_SLACK = timedelta(minutes=5)


async def check_receipt(
    db: AsyncSession, *, order: Order, photo_ref: str, transfer_id: uuid.UUID | None = None
) -> None:
    """The hard rules: uploaded during this shopping trip, and not another payment's receipt. 422 otherwise."""
    taken = uploaded_at(photo_ref)
    started = order.shopping_started_at
    if started is not None and started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    if taken is None or (started is not None and taken < started - CLOCK_SLACK) \
            or taken > datetime.now(timezone.utc) + CLOCK_SLACK:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Take a new photo of what you bought. A photo from before this order can't be used.",
        )
    reused = select(VendorTransfer.id).where(VendorTransfer.photo_ref == photo_ref)
    if transfer_id is not None:
        reused = reused.where(VendorTransfer.id != transfer_id)
    if (await db.execute(reused)).first() is not None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "That photo is already the receipt for another payment. Take a photo of these goods.",
        )


async def _where(db: AsyncSession, order: Order, loc: dict | None) -> tuple[str, float | None]:
    """The soft rule: where the photo was taken, and (when outside) by how far."""
    if loc is None:
        return NO_LOCATION, None
    if loc.get("mocked"):
        return FAKED, None
    market = (await db.execute(select(Market).where(Market.id == order.market_id))).scalar_one_or_none()
    pieces = list((await db.execute(
        select(MarketOutline.points).where(MarketOutline.market_id == order.market_id)
    )).scalars().all())
    if pieces and market is not None:
        check, far = perimeter.check(
            market, pieces, latitude=loc["latitude"], longitude=loc["longitude"], accuracy_m=loc["accuracy_m"],
        )
        return check, far
    if loc["accuracy_m"] > perimeter.MAX_ACCURACY_M or market is None or market.latitude is None:
        return VAGUE, None
    far = perimeter.metres((market.latitude, market.longitude), (loc["latitude"], loc["longitude"])) - NEAR_PIN_M
    return (INSIDE, None) if far <= loc["accuracy_m"] else (OUTSIDE, far)


async def record(db: AsyncSession, *, transfer: VendorTransfer, order: Order, agent_id: uuid.UUID, loc: dict | None) -> None:
    """Keep where the receipt photo was taken on the payment, and tell admins when it's flagged."""
    check, far = await _where(db, order, loc)
    transfer.photo_check = check
    if loc is not None:
        transfer.photo_latitude, transfer.photo_longitude = loc["latitude"], loc["longitude"]
        transfer.photo_accuracy_m = loc["accuracy_m"]
    await db.flush()
    if check not in FLAGGED:
        return
    why = {
        OUTSIDE: f"taken about {round(far or 0)} m outside the market",
        FAKED: "taken with a location-changing app on",
        NO_LOCATION: "taken with no location",
    }[check]
    recorder.log(
        db, f"purchase.photo_{check}", f"Receipt photo for N{transfer.amount} {why}", order=order,
        agent_id=agent_id, latitude=transfer.photo_latitude, longitude=transfer.photo_longitude,
    )
    await notif_service.notify_admins(
        db, kind="photo_alert", order_id=order.id,
        message=f"Check order {str(order.id)[:8]}: the receipt photo for a N{transfer.amount} payment was {why}.",
    )
