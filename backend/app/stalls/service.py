"""Confirming new stalls: the market's Hub shopkeeper checks a stall an agent registered is real.

An agent registers a stall at the stall (markets.service.create_vendor): its owner's payout account, a live
photo, and where the agent's phone was. It starts PENDING and can't be paid (jit.service.payable_stall) until
someone who knows the market confirms it:

* the Hub shopkeeper of that market, who is told at once (in the Hub app, pushed to their phone);
* or an admin: when the market has no hub, or when the hub hasn't answered in 10 minutes (escalate_waiting),
  so an agent is never left stuck at a stall for long.

A stall registered from outside the market's walked edges, or with GPS too rough to tell, is saved (the agent
isn't stuck at the stall) but only an admin can confirm it: a shopkeeper and an agent working together are exactly
who'd register a "stall" that isn't in the market. Nobody confirms a stall they registered themselves. Admins are
told about every new stall and every decision a shopkeeper makes.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.hubs.models import Hub
from app.jit.models import Seller, StallStatus
from app.markets import perimeter
from app.markets.models import Market
from app.notifications import service as notif_service

# How long a new stall may wait for the hub before admins are asked to confirm it instead.
ESCALATE_AFTER = timedelta(minutes=10)
# How many stalls already decided a reviewer sees under the waiting ones.
RECENT_DECIDED = 30


def _who(user: User | None) -> str:
    return (user.full_name or user.phone or "Someone") if user else "Someone"


async def _names(db: AsyncSession, ids: set) -> dict:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    rows = (await db.execute(select(User).where(User.id.in_(ids)))).scalars().all()
    return {u.id: _who(u) for u in rows}


async def review_rows(db: AsyncSession, stalls: list[Seller]) -> list[dict]:
    """Stalls as a reviewer sees them (StallReviewOut): everything needed to judge one, without the full account
    number."""
    names = await _names(db, {v.created_by for v in stalls} | {v.decided_by for v in stalls} | {v.pinned_by for v in stalls})
    market_ids = {v.market_id for v in stalls}
    markets = {
        m.id: m.name
        for m in (await db.execute(select(Market).where(Market.id.in_(market_ids)))).scalars().all()
    } if market_ids else {}
    return [
        {
            **{k: getattr(v, k) for k in (
                "id", "market_id", "name", "stall_description", "phone", "photo_ref", "account_name", "bank_code",
                "latitude", "longitude", "location_check", "location_accuracy_m", "location_outside_m", "status",
                "created_at",
                "decision_note", "decided_at",
            )},
            "market_name": markets.get(v.market_id),
            "account_last4": v.account_number[-4:] if v.account_number else None,
            "registered_by": names.get(v.created_by),
            "decided_by": names.get(v.decided_by),
            "pinned_latitude": v.pinned_latitude,
            "pinned_longitude": v.pinned_longitude,
            "pinned_accuracy_m": v.pinned_accuracy_m,
            "pinned_at": v.pinned_at,
            "pinned_by": names.get(v.pinned_by),
        }
        for v in stalls
    ]


async def _hub_shopkeepers(db: AsyncSession, market_id: uuid.UUID) -> list[tuple[Hub, uuid.UUID]]:
    hubs = (await db.execute(select(Hub).where(Hub.market_id == market_id, Hub.live()))).scalars().all()
    return [(h, h.user_id) for h in hubs]


async def announce(db: AsyncSession, *, stall: Seller, market: Market, agent_id: uuid.UUID) -> None:
    """A new stall: ask the market's Hub shopkeeper(s) to confirm it, and tell admins. With no hub in the market,
    admins are asked to confirm it themselves."""
    agent = (await db.execute(select(User).where(User.id == agent_id))).scalar_one_or_none()
    if stall.location_check in perimeter.NEEDS_ADMIN:
        where = (f"about {round(stall.location_outside_m or 0)} m outside the market's edges"
                 if stall.location_check == perimeter.OUTSIDE else "with GPS too rough to tell where it was")
        await notif_service.notify_admins(
            db, kind="stall_alert",
            message=f"Needs your review: {stall.name} at {market.name} was registered by {_who(agent)} {where}. "
                    "Only an admin can confirm it.",
        )
        stall.escalated_at = datetime.now(timezone.utc)  # admins already have it: no "still waiting" later
        await db.flush()
        return
    shopkeepers = await _hub_shopkeepers(db, market.id)
    for _hub, user_id in shopkeepers:
        if user_id == agent_id:
            continue  # nobody confirms their own registration
        await notif_service.send(
            db, user_id=user_id, kind="stall_review",
            message=f"New stall to confirm: {stall.name}, registered by {_who(agent)}. Check the photo and confirm it's real.",
        )
    unchecked = " Its location couldn't be checked (the market isn't measured yet)." if stall.location_check == "unchecked" else ""
    if shopkeepers:
        hub_names = ", ".join(h.name for h, _ in shopkeepers)
        message = f"New stall at {market.name}: {stall.name}, by {_who(agent)}. Waiting for {hub_names} to confirm.{unchecked}"
    else:
        message = f"New stall at {market.name}: {stall.name}, by {_who(agent)}. The market has no hub: please confirm it.{unchecked}"
    await notif_service.notify_admins(db, kind="stall_alert", message=message)


async def _load(db: AsyncSession, stall_id: uuid.UUID) -> Seller:
    stall = (await db.execute(select(Seller).where(Seller.id == stall_id))).scalar_one_or_none()
    if stall is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stall not found")
    return stall


async def decide(
    db: AsyncSession, *, stall: Seller, by: User, confirm: bool, note: str | None, as_admin: bool
) -> Seller:
    """Confirm or turn down a waiting stall. A reason is needed to turn one down (the agent sees it)."""
    if stall.status != StallStatus.PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{stall.name} has already been {stall.status}")
    if stall.created_by == by.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You registered this stall, so someone else has to confirm it")
    note = (note or "").strip() or None
    if not confirm and not note:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say why it's turned down: the agent will see it")

    stall.status = StallStatus.CONFIRMED if confirm else StallStatus.REJECTED
    stall.decided_by = by.id
    stall.decided_at = datetime.now(timezone.utc)
    stall.decision_note = note
    await db.flush()

    market = (await db.execute(select(Market).where(Market.id == stall.market_id))).scalar_one_or_none()
    where = market.name if market else "the market"
    if stall.created_by:
        await notif_service.send(
            db, user_id=stall.created_by, kind="stall_decided",
            message=(f"{stall.name} is confirmed. You can pay it now." if confirm
                     else f"{stall.name} was turned down: {note}"),
        )
    if not as_admin:
        verdict = "confirmed" if confirm else f"turned down ({note})"
        await notif_service.notify_admins(
            db, kind="stall_alert", message=f"{_who(by)} {verdict} the stall {stall.name} at {where}.",
        )
    return stall


async def decide_as_shopkeeper(db: AsyncSession, *, user: User, stall_id: uuid.UUID, confirm: bool, note: str | None) -> Seller:
    hub = (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none()
    stall = await _load(db, stall_id)
    if hub is None or hub.market_id != stall.market_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stall not found in your hub's market")
    if stall.location_check in perimeter.NEEDS_ADMIN:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "An admin has to check this stall: it was registered from outside the market's edges, or the GPS was too rough.",
        )
    return await decide(db, stall=stall, by=user, confirm=confirm, note=note, as_admin=False)


async def decide_as_admin(db: AsyncSession, *, user: User, stall_id: uuid.UUID, confirm: bool, note: str | None) -> Seller:
    return await decide(db, stall=await _load(db, stall_id), by=user, confirm=confirm, note=note, as_admin=True)


async def list_for_hub(db: AsyncSession, *, user: User) -> list[dict]:
    """The hub's market: stalls waiting to be confirmed (oldest first), then the most recently decided."""
    hub = (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none()
    if hub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No hub is linked to this account")
    return await _list(db, market_id=hub.market_id)


async def list_for_admin(db: AsyncSession, *, market_id: uuid.UUID | None = None) -> list[dict]:
    return await _list(db, market_id=market_id)


async def _list(db: AsyncSession, *, market_id: uuid.UUID | None) -> list[dict]:
    where = [Seller.market_id == market_id] if market_id else []
    waiting = (await db.execute(
        select(Seller).where(Seller.status == StallStatus.PENDING, *where).order_by(Seller.created_at.asc())
    )).scalars().all()
    decided = (await db.execute(
        select(Seller)
        .where(Seller.status.in_([StallStatus.CONFIRMED, StallStatus.REJECTED]), Seller.decided_at.is_not(None), *where)
        .order_by(Seller.decided_at.desc())
        .limit(RECENT_DECIDED)
    )).scalars().all()
    return await review_rows(db, [*waiting, *decided])


async def escalate_waiting(db: AsyncSession) -> int:
    """Background job: stalls still waiting for the hub after 10 minutes are handed to admins (told once each),
    so an agent isn't left stuck at a stall. Returns how many."""
    cutoff = datetime.now(timezone.utc) - ESCALATE_AFTER
    stalls = (await db.execute(
        select(Seller).where(
            Seller.status == StallStatus.PENDING, Seller.escalated_at.is_(None), Seller.created_at <= cutoff,
        ).limit(100)
    )).scalars().all()
    if not stalls:
        return 0
    markets = {
        m.id: m.name
        for m in (await db.execute(select(Market).where(Market.id.in_({v.market_id for v in stalls})))).scalars().all()
    }
    now = datetime.now(timezone.utc)
    for v in stalls:
        await notif_service.notify_admins(
            db, kind="stall_alert",
            message=f"{v.name} at {markets.get(v.market_id, 'a market')} has waited over 10 minutes for the hub. "
                    "An agent may be waiting at the stall: please confirm or turn it down.",
        )
        v.escalated_at = now
    await db.flush()
    return len(stalls)


# A Hub pin must be at least this sure: it's meant to be better than the agent's reading.
PIN_MAX_ACCURACY_M = 30


async def _hub_of(db: AsyncSession, user: User) -> Hub:
    hub = (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none()
    if hub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No hub is linked to this account")
    return hub


async def pin(
    db: AsyncSession, *, user: User, stall_id: uuid.UUID, latitude: float, longitude: float, accuracy_m: float,
    mocked: bool,
) -> Seller:
    """The Hub shopkeeper, standing at the stall, pins where it really is. Refused when the reading is rough or faked
    (a faked one is logged and told to admins). Pinned outside the market's walked edges: kept, and admins told (it
    then shows among the Walk page's suggestions). It doesn't change who may confirm the stall."""
    hub = await _hub_of(db, user)
    stall = await _load(db, stall_id)
    if stall.market_id != hub.market_id or stall.status == StallStatus.REJECTED:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stall not found in your hub's market")
    market = (await db.execute(select(Market).where(Market.id == stall.market_id))).scalar_one()
    if mocked:
        from app.activity import recorder

        recorder.log(db, "stall.faked_pin", f"{_who(user)} tried to pin {stall.name} with a faked location",
                     market_id=market.id, hub_id=hub.id, latitude=latitude, longitude=longitude)
        await notif_service.notify_admins(
            db, kind="stall_alert",
            message=f"Faked location: {_who(user)} ({hub.name}) tried to pin {stall.name} with a location-changing app on.",
        )
        await db.commit()  # the 422 below rolls the request back; the log and the alert must stay
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                            "Your phone's location looks faked. Turn off the app that changes it. Admins have been told.")
    if accuracy_m > PIN_MAX_ACCURACY_M:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Your GPS is only sure to about {round(accuracy_m)} m. Wait a moment, or step out from under the roof, "
            f"until it's {PIN_MAX_ACCURACY_M} m or better.",
        )
    stall.pinned_latitude, stall.pinned_longitude, stall.pinned_accuracy_m = latitude, longitude, accuracy_m
    stall.pinned_at, stall.pinned_by = datetime.now(timezone.utc), user.id
    await db.flush()

    from app.markets.models import MarketOutline

    pieces = list((await db.execute(select(MarketOutline.points).where(MarketOutline.market_id == market.id))).scalars().all())
    check, far = perimeter.check(market, pieces, latitude=latitude, longitude=longitude, accuracy_m=accuracy_m)
    if check == perimeter.OUTSIDE:
        await notif_service.notify_admins(
            db, kind="stall_alert",
            message=f"{_who(user)} ({hub.name}) pinned {stall.name} about {round(far or 0)} m outside {market.name}'s "
                    "walked edges. If the market reaches there, include it on the Walk page.",
        )
    return stall


async def list_market_for_hub(db: AsyncSession, *, user: User) -> list[dict]:
    """Every stall in the hub's market that isn't turned down (confirmed first, then waiting), with how many prices
    each has: for the Hub to pin them and keep prices for vendors who don't."""
    from app.jit.models import StallPrice

    hub = await _hub_of(db, user)
    stalls = (await db.execute(
        select(Seller).where(Seller.market_id == hub.market_id, Seller.status != StallStatus.REJECTED)
    )).scalars().all()
    counts: dict = {}
    if stalls:
        for (sid,) in (await db.execute(select(StallPrice.seller_id).where(StallPrice.seller_id.in_([v.id for v in stalls])))).all():
            counts[sid] = counts.get(sid, 0) + 1
    stalls = sorted(stalls, key=lambda v: (v.status != StallStatus.CONFIRMED, v.name.lower()))
    rows = await review_rows(db, stalls)
    for row in rows:
        row["price_count"] = counts.get(row["id"], 0)
    return rows


async def one_for_hub(db: AsyncSession, *, user: User, stall_id: uuid.UUID) -> dict:
    hub = await _hub_of(db, user)
    stall = await _load(db, stall_id)
    if stall.market_id != hub.market_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Stall not found in your hub's market")
    return (await review_rows(db, [stall]))[0]
