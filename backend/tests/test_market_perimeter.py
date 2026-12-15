"""A market's edges, walked on site in pieces, and the check that an agent registering a stall is inside them
(markets/perimeter.py).

Until a market has been walked there's no guessed default: stalls are saved but marked "unchecked".
"""

import math
import random
import uuid

import pytest
from fastapi import HTTPException

from app.core.enums import AdminLevel, UserRole, UserStatus
from app.core.security import hash_password
from app.markets import perimeter
from app.markets.models import Agent, Market
from tests.conftest import add_user, set_role, stall_photo

# The middle of a made-up market (around Balogun, Lagos).
MID = (6.4550, 3.3841)
PHONE_AGENT = "+2348040000102"
ADMIN_EMAIL = "measure@qyka.test"
ADMIN_PASSWORD = "test-admin-password"


def at(north_m: float, east_m: float, accuracy_m: float = 5, t: float | None = None) -> dict:
    """A GPS reading `north_m` / `east_m` metres from the middle of the market (`t`: seconds into the walk)."""
    p = {
        "latitude": MID[0] + north_m / 111_195,
        "longitude": MID[1] + east_m / (111_195 * math.cos(math.radians(MID[0]))),
        "accuracy_m": accuracy_m,
    }
    if t is not None:
        p["at"] = int(1_700_000_000_000 + t * 1000)
    return p


def walk_rectangle(north: float, south: float, east: float, west: float, step: float = 8) -> list[dict]:
    """Walking the edge of a rectangle at about 1.3 m/s, a point every `step` metres, back to the start."""
    corners = [(north, west), (north, east), (south, east), (south, west), (north, west)]
    pts, t = [], 0.0
    for (n1, e1), (n2, e2) in zip(corners, corners[1:]):
        length = math.hypot(n2 - n1, e2 - e1)
        for i in range(int(length // step)):
            f = i * step / length
            pts.append(at(n1 + (n2 - n1) * f, e1 + (e2 - e1) * f, t=t))
            t += step / 1.3
    return pts


def account() -> dict:
    """The rest of a new stall: the owner's payout account and a fresh photo."""
    return {"account_number": "9012345678", "bank_code": "999992", "photo_ref": stall_photo(), "phone": "08031234567"}


def market() -> Market:
    return Market(name="Test Market", city="Lagos", state="Lagos", latitude=MID[0], longitude=MID[1])


def check(pieces: list[list[dict]], north_m: float, east_m: float, accuracy_m: float = 10, margin: int = 15) -> str:
    """Just the verdict ("inside", "outside", ...); `margin` is the market's own edge slack."""
    p = at(north_m, east_m, accuracy_m)
    m = market()
    m.edge_margin_m = margin
    return perimeter.check(m, pieces, latitude=p["latitude"], longitude=p["longitude"], accuracy_m=accuracy_m)[0]


# --- Cleaning a walk ------------------------------------------------------------------------------


def test_a_walk_round_the_edge_becomes_a_tidy_shape():
    walk = perimeter.clean_walk(walk_rectangle(100, -100, 150, -150))
    assert 55_000 < walk["area_m2"] < 65_000  # 200 m x 300 m
    assert len(walk["points"]) <= 12  # the straight sides simplified down to (about) the corners
    assert perimeter.metres(walk["centre"], MID) < 5


def test_vague_readings_and_gps_jumps_are_dropped():
    pts = walk_rectangle(100, -100, 150, -150)
    clean = perimeter.clean_walk(pts)
    noisy = list(pts)
    noisy.insert(10, {**at(900, 900), "at": pts[9]["at"] + 500})  # a jump of ~1 km in half a second
    noisy.insert(20, at(-700, 0, accuracy_m=80))  # a vague reading
    got = perimeter.clean_walk(noisy)
    assert abs(got["area_m2"] - clean["area_m2"]) < 1


def test_a_long_noisy_walk_is_kept_small():
    random.seed(1)
    pts = []
    for p in walk_rectangle(400, -400, 400, -400, step=4):
        pts.append({**p, "latitude": p["latitude"] + random.uniform(-1, 1) / 111_195})
    assert len(perimeter.clean_walk(pts)["points"]) <= perimeter.WALK_MAX_POINTS


@pytest.mark.parametrize(
    "pts, words",
    [
        ([at(0, 0), at(1, 1), at(0, 2)], "Too few good GPS points"),
        ([at(i * 10, 0, t=i * 8) for i in range(20)], "straight line"),
        ([at(0, 0, t=0), at(10, 0, t=8), at(10, 10, t=16), at(0, 10, t=24)], "only encloses"),
        ([at(80, i * 10, accuracy_m=50) for i in range(10)], "Too few good GPS points"),
    ],
)
def test_walks_that_make_no_usable_shape_are_refused(pts, words):
    with pytest.raises(HTTPException) as e:
        perimeter.clean_walk(pts)
    assert e.value.status_code == 422 and words in e.value.detail


# --- Checking -------------------------------------------------------------------------------------


def test_a_market_not_walked_yet_is_unchecked():
    assert check([], 5000, 0) == perimeter.UNCHECKED


def test_a_reading_too_rough_to_tell_is_vague_even_before_walking():
    assert check([], 0, 0, accuracy_m=150) == perimeter.VAGUE


def test_inside_outside_and_the_phones_own_accuracy():
    piece = perimeter.clean_walk(walk_rectangle(100, -100, 150, -150))["points"]
    assert check([piece], 0, 0) == perimeter.INSIDE
    # 20 m past the edge, but the phone is only sure to 10 m (+ the edge margin): could be inside.
    assert check([piece], 120, 0, accuracy_m=10) == perimeter.INSIDE
    assert check([piece], 300, 0) == perimeter.OUTSIDE
    p = at(300, 0)
    _, far = perimeter.check(market(), [piece], latitude=p["latitude"], longitude=p["longitude"], accuracy_m=10)
    assert 170 < far < 180  # 200 m past the edge, less the phone's 10 m and the 15 m slack


def test_each_market_has_its_own_slack_at_the_edge():
    piece = perimeter.clean_walk(walk_rectangle(100, -100, 150, -150))["points"]
    # 40 m past the edge: outside with the usual 15 m, inside for a market that spills onto the road (50 m).
    assert check([piece], 140, 0, accuracy_m=5) == perimeter.OUTSIDE
    assert check([piece], 140, 0, accuracy_m=5, margin=50) == perimeter.INSIDE


def test_inside_any_piece_counts_so_a_missed_part_can_be_added():
    main = perimeter.clean_walk(walk_rectangle(100, -100, 150, -150))["points"]
    # The lane running north from the market, missed on the first walk.
    lane = perimeter.clean_walk(walk_rectangle(400, 80, 30, -30))["points"]
    assert check([main], 300, 0) == perimeter.OUTSIDE
    assert check([main, lane], 300, 0) == perimeter.INSIDE
    # An L-shape: the empty corner beside the lane is still outside.
    assert check([main, lane], 300, 140) == perimeter.OUTSIDE


# --- Through the API ------------------------------------------------------------------------------


async def _setup(client, db_session_factory):
    from sqlalchemy import select

    from app.auth.models import User

    r = await client.post("/auth/request-otp", json={"identifier": PHONE_AGENT})
    r = await client.post("/auth/verify-otp", json={"identifier": PHONE_AGENT, "code": r.json()["dev_otp"]})
    agent_h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == PHONE_AGENT))).scalar_one()
        await set_role(s, agent, UserRole.AGENT)
        m = Market(name="Test Market", city="Lagos", state="Lagos", latitude=6.6, longitude=3.5)
        s.add(m)
        await s.flush()
        s.add(Agent(user_id=agent.id, assigned_market_id=m.id, is_available=True))
        await add_user(
            s, UserRole.ADMIN, customer=False, email=ADMIN_EMAIL,
            password_hash=hash_password(ADMIN_PASSWORD), admin_level=AdminLevel.OWNER,
            status=UserStatus.ACTIVE, is_email_verified=True,
        )
        await s.commit()
        market_id = m.id
    r = await client.post("/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    admin_h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    return agent_h, admin_h, market_id


@pytest.mark.asyncio
async def test_walking_pieces_through_the_api(client, db_session_factory):
    agent_h, admin_h, market_id = await _setup(client, db_session_factory)
    vendors, outlines = f"/markets/{market_id}/vendors", f"/markets/{market_id}/outlines"

    r = await client.post(vendors, headers=agent_h, json={"name": "Early", **account(), **at(300, 0)})
    assert r.status_code == 201, r.text
    assert r.json()["location_check"] == "unchecked"

    # Only an admin walks the edges.
    walk = {"points": walk_rectangle(100, -100, 150, -150)}
    assert (await client.post(outlines, headers=agent_h, json=walk)).status_code == 403
    r = await client.post(outlines, headers=admin_h, json=walk)
    assert r.status_code == 201, r.text
    main_id = r.json()["id"]
    assert r.json()["created_by"] and 55_000 < r.json()["area_m2"] < 65_000

    # The market now counts its pieces, and its map point moved to the middle of what was walked.
    m = next(x for x in (await client.get("/markets?active_only=false", headers=admin_h)).json() if x["id"] == str(market_id))
    assert m["outline_count"] == 1 and m["edges_updated_at"]
    assert perimeter.metres((m["latitude"], m["longitude"]), MID) < 5

    r = await client.post(vendors, headers=agent_h, json={"name": "Inside", **account(), **at(50, 50)})
    assert r.status_code == 201 and r.json()["location_check"] == "inside"
    # Outside the edges: not refused (the agent isn't stuck), but marked for an admin to review.
    r = await client.post(vendors, headers=agent_h, json={"name": "Lane stall", **account(), **at(300, 0)})
    assert r.status_code == 201 and r.json()["location_check"] == "outside"

    # Patch: walk the lane that was missed, and the stall there is inside.
    r = await client.post(outlines, headers=admin_h, json={"points": walk_rectangle(400, 80, 30, -30)})
    assert r.status_code == 201, r.text
    lane_id = r.json()["id"]
    r = await client.post(vendors, headers=agent_h, json={"name": "Lane stall B", **account(), **at(300, 0)})
    assert r.status_code == 201 and r.json()["location_check"] == "inside"
    assert len((await client.get(outlines, headers=admin_h)).json()) == 2

    # Delete a piece walked wrong.
    assert (await client.delete(f"{outlines}/{uuid.uuid4()}", headers=admin_h)).status_code == 404
    assert (await client.delete(f"{outlines}/{lane_id}", headers=admin_h)).status_code == 204
    assert [o["id"] for o in (await client.get(outlines, headers=admin_h)).json()] == [main_id]
    r = await client.post(vendors, headers=agent_h, json={"name": "Lane stall 2", **account(), **at(300, 0)})
    assert r.status_code == 201 and r.json()["location_check"] == "outside"

    # The market's edge slack is set per market (by an admin, within 0-200 m).
    assert (await client.patch(f"/markets/{market_id}", headers=admin_h, json={"edge_margin_m": 500})).status_code == 422
    r = await client.patch(f"/markets/{market_id}", headers=admin_h, json={"edge_margin_m": 40})
    assert r.status_code == 200 and r.json()["edge_margin_m"] == 40


@pytest.mark.asyncio
async def test_stalls_outside_the_edges_are_suggestions_an_admin_includes_or_ignores(client, db_session_factory):
    from sqlalchemy import update

    from app.jit.models import Seller, StallStatus

    agent_h, admin_h, market_id = await _setup(client, db_session_factory)
    vendors, outlines = f"/markets/{market_id}/vendors", f"/markets/{market_id}/outlines"
    suggestions = f"/markets/{market_id}/edge-suggestions"

    # Registered before the market was walked (so not checked), then confirmed by the hub.
    ids = {}
    for name, (n, e) in {"Far lane": (300, 0), "Way out": (900, 900), "Inside": (0, 0), "Pending": (310, 0)}.items():
        r = await client.post(vendors, headers=agent_h, json={"name": name, **account(), **at(n, e)})
        ids[name] = uuid.UUID(r.json()["id"])
    async with db_session_factory() as s:
        await s.execute(update(Seller).where(Seller.id.in_([ids["Far lane"], ids["Way out"], ids["Inside"]]))
                        .values(status=StallStatus.CONFIRMED))
        await s.commit()

    assert (await client.get(suggestions, headers=admin_h)).json() == []  # nothing walked yet: walk first
    await client.post(outlines, headers=admin_h, json={"points": walk_rectangle(100, -100, 150, -150)})

    r = await client.get(suggestions, headers=admin_h)
    assert [s["name"] for s in r.json()] == ["Far lane", "Way out"]  # nearest first; inside and unconfirmed aren't
    assert (await client.get(suggestions, headers=agent_h)).status_code == 403

    # Include: a small piece round the stall, so a stall there now counts as inside.
    assert (await client.post(f"{suggestions}/{ids['Far lane']}/include", headers=admin_h)).status_code == 204
    pieces = (await client.get(outlines, headers=admin_h)).json()
    assert [p["from_stall"] for p in pieces] == [None, "Far lane"]
    r = await client.post(vendors, headers=agent_h, json={"name": "Next door", **account(), **at(305, 5)})
    assert r.status_code == 201 and r.json()["location_check"] == "inside"

    # Ignore: not suggested again, and nothing added. Each is decided once.
    assert (await client.post(f"{suggestions}/{ids['Way out']}/ignore", headers=admin_h)).status_code == 204
    assert (await client.get(suggestions, headers=admin_h)).json() == []
    assert len((await client.get(outlines, headers=admin_h)).json()) == 2
    assert (await client.post(f"{suggestions}/{ids['Way out']}/include", headers=admin_h)).status_code == 409


@pytest.mark.asyncio
async def test_agents_get_the_market_shape_for_their_map(client, db_session_factory):
    agent_h, admin_h, market_id = await _setup(client, db_session_factory)
    assert (await client.get(f"/markets/{market_id}/edges", headers=agent_h)).json() == []
    await client.post(f"/markets/{market_id}/outlines", headers=admin_h, json={"points": walk_rectangle(100, -100, 150, -150)})
    r = await client.get(f"/markets/{market_id}/edges", headers=agent_h)
    assert r.status_code == 200 and len(r.json()) == 1 and {"latitude", "longitude"} <= set(r.json()[0][0])
    customer_h = {"Authorization": f"Bearer {(await client.post('/auth/verify-otp', json={'identifier': '+2348040000777', 'code': (await client.post('/auth/request-otp', json={'identifier': '+2348040000777'})).json()['dev_otp']})).json()['access_token']}"}
    assert (await client.get(f"/markets/{market_id}/edges", headers=customer_h)).status_code == 403
