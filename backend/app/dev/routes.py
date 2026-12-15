"""Dev-only helpers. Disabled entirely on any deployed server (production or staging).

The seed endpoint solves the testing hassle: one call returns ready-to-use
admin, agent, and customer tokens (verified, roles set, an agent record and a
market created) so you don't have to walk the OTP flow three times to test a
single order.
"""

import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.auth.models import User
from app.core.config import settings
from app.platform_settings import service as platform
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.auth import sessions
from app.core import roles
from app.core.enums import LedgerDirection, UserRole, UserStatus
from app.core.phone import normalize_phone
from app.core.security import create_access_token
from app.float import service as float_service
from app.jit.models import Seller, StallStatus
from app.markets.directory import DIRECTORY_MARKETS, upsert_directory_markets
from app.markets.models import Agent, Market

router = APIRouter()


def _guard() -> None:
    # /dev/seed hands out an admin token: never on a server anyone can reach
    # (production or staging), only on a developer's machine.
    if settings.is_deployed:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")


async def _make_user(
    db, phone, role, full_name: str | None = None, default_delivery_address: str | None = None
) -> User:
    phone = normalize_phone(phone)
    result = await db.execute(select(User).where(User.phone == phone))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            phone=phone, active_role=role, status=UserStatus.ACTIVE,
            is_phone_verified=True, basket_cap_kobo=await platform.default_basket_cap_kobo(db),
            full_name=full_name, default_delivery_address=default_delivery_address,
        )
        db.add(user)
        await db.flush()
    # Real grants, the same call an approval makes: a dev agent also has a
    # customer side (like any normal sign-up); an admin stands alone.
    if role is not UserRole.ADMIN:
        await roles.grant(db, user=user, role=UserRole.CUSTOMER, make_active=role is UserRole.CUSTOMER)
    if role is not UserRole.CUSTOMER:
        await roles.grant(db, user=user, role=role)
    # Backfill so personas seeded before this field existed also skip
    # the frontend's onboarding redirect (AuthProvider sends anyone
    # without a full_name to /setup).
    if full_name and not user.full_name:
        user.full_name = full_name
    if default_delivery_address and not user.default_delivery_address:
        user.default_delivery_address = default_delivery_address
    return user


# The launch markets themselves live in app/markets/directory.py (shared with
# the slug migration), so the dev seed upserts exactly what production has.

# Stalls per market — customer browse; agent still bargains live prices
SEED_VENDORS: dict[str, list[dict]] = {
    "Balogun Market": [
        {"name": "Mama Chidinma", "stall_description": "Fresh peppers, tomatoes & onions"},
        {"name": "Alhaja Provisions", "stall_description": "Rice, beans, oil & pantry staples"},
        {"name": "Baba Fish Corner", "stall_description": "Fresh & smoked fish"},
        {"name": "Iya Ibeji Spices", "stall_description": "Ground peppers, seasoning & herbs"},
        {"name": "Green Basket Produce", "stall_description": "Leafy greens, ugwu & scent leaf"},
        {"name": "Okada Protein Hub", "stall_description": "Chicken, turkey & goat"},
    ],
    "Mile 12 Market": [
        {"name": "Wholesale Peppers", "stall_description": "Bulk peppers & tomatoes"},
        {"name": "Tomato King", "stall_description": "Fresh tomatoes by the basket"},
        {"name": "Onion Row 4", "stall_description": "Red & white onions"},
        {"name": "Leafy Greens Co-op", "stall_description": "Ugwu, spinach & scent leaf"},
        {"name": "Yam & Cassava Yard", "stall_description": "Tubers and flour"},
    ],
    "Bodija Market": [
        {"name": "Iya Risi Grains", "stall_description": "Rice, beans & garri"},
        {"name": "Fresh Catch Bodija", "stall_description": "River fish & stockfish"},
        {"name": "Pepper Mama", "stall_description": "Atarodo, tatase & shombo"},
        {"name": "Palm Oil Shed", "stall_description": "Red oil & groundnut oil"},
        {"name": "Family Provisions", "stall_description": "Everyday kitchen staples"},
    ],
    "Wuse Market": [
        {"name": "Capital Greens", "stall_description": "Produce & salad mixes"},
        {"name": "Suya Protein Spot", "stall_description": "Beef, chicken & spices"},
        {"name": "Pantry Hub Wuse", "stall_description": "Imported & local groceries"},
        {"name": "Fruit Lane", "stall_description": "Seasonal fruits"},
        {"name": "Spice & Seasoning", "stall_description": "Seasoning cubes & dry pepper"},
    ],
}


async def _upsert_vendors(db: AsyncSession, market: Market) -> list[dict]:
    specs = SEED_VENDORS.get(next(
        (d["name"] for d in DIRECTORY_MARKETS if d["slug"] == market.slug), market.name
    ), [])
    out = []
    for spec in specs:
        result = await db.execute(
            select(Seller).where(
                Seller.market_id == market.id,
                Seller.name == spec["name"],
            )
        )
        seller = result.scalar_one_or_none()
        if seller is None:
            seller = Seller(
                market_id=market.id,
                name=spec["name"],
                stall_description=spec.get("stall_description"),
            )
            db.add(seller)
        else:
            seller.stall_description = spec.get("stall_description")
        # Seeded stalls are ready to pay: confirmed, with a test account (outside production the
        # transfer rail accepts any 10-digit number on the test bank code).
        seller.status = StallStatus.CONFIRMED
        seller.account_number = seller.account_number or "9012345678"
        seller.bank_code = seller.bank_code or "999992"
        seller.account_name = seller.account_name or seller.name.upper()
        await db.flush()
        out.append({"id": str(seller.id), "name": seller.name})
    return out


@router.post("/seed")
async def seed(db: AsyncSession = Depends(get_db)):
    """Create admin + agent + customer + markets, seed float, return tokens."""
    _guard()
    admin = await _make_user(db, "+2340000000001", UserRole.ADMIN, full_name="Dev Admin")
    agent_user = await _make_user(
        db, "+2340000000002", UserRole.AGENT,
        full_name="Dev Agent", default_delivery_address="12 Agent Lodge, Lagos Island",
    )
    customer = await _make_user(
        db, "+2340000000003", UserRole.CUSTOMER,
        full_name="Dev Customer", default_delivery_address="45 Customer Close, Ikeja, Lagos",
    )

    markets_out = []
    vendors_out: dict[str, list] = {}
    primary = None
    for market in await upsert_directory_markets(db):
        vendors_out[market.name] = await _upsert_vendors(db, market)
        markets_out.append({"id": str(market.id), "name": market.name})
        if primary is None:
            primary = market

    assert primary is not None

    # an agent record tied to the agent user + primary market
    result = await db.execute(select(Agent).where(Agent.user_id == agent_user.id))
    agent = result.scalar_one_or_none()
    if agent is None:
        agent = Agent(
            user_id=agent_user.id, assigned_market_id=primary.id, is_available=True
        )
        db.add(agent)
        await db.flush()
    else:
        agent.assigned_market_id = primary.id

    # seed the float pool on primary if empty
    balance = await float_service.get_pool_balance(db, primary.id)
    if balance == 0:
        await float_service.record_movement(
            db, direction=LedgerDirection.CREDIT,
            amount=__import__("decimal").Decimal("500000.00"),
            market_id=primary.id, note="Dev seed float",
        )
    await db.flush()

    return {
        "admin_token": create_access_token(admin),   # admins have no session
        "agent_token": (await sessions.issue(db, user=agent_user, device_label="dev seed"))["access_token"],
        "customer_token": (await sessions.issue(db, user=customer, device_label="dev seed"))["access_token"],
        "market_id": str(primary.id),
        "markets": markets_out,
        "vendors": vendors_out,
        "agent_user_id": str(agent_user.id),
        "note": "Paste a token into Swagger's Authorize as: Bearer <token>",
    }


@router.post("/seed-markets")
async def seed_markets(db: AsyncSession = Depends(get_db)):
    """Upsert the marketing directory markets + stall vendors."""
    _guard()
    out = []
    for market in await upsert_directory_markets(db):
        vendors = await _upsert_vendors(db, market)
        out.append({
            "id": str(market.id),
            "name": market.name,
            "city": market.city,
            "vendors": vendors,
        })
    await db.flush()
    return {"markets": out, "count": len(out)}

