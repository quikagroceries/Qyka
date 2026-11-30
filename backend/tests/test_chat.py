"""Chat: customer and assigned agent can post/read; anyone else gets 403."""

import uuid

import pytest
from app.core.enums import AdminLevel
from sqlalchemy import select

PHONE_CUST = "+2348010000001"
PHONE_AGENT = "+2348020000002"
PHONE_OUTSIDER = "+2348030000003"


from tests.conftest import set_role


async def _login(client, phone):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": code})
    return r.json()["access_token"]


async def _setup_order(client, db_session_factory):
    """Customer + agent, agent assigned to a fresh order via the admin route."""
    from app.auth.models import User
    from app.core.enums import UserRole

    market_id = uuid.uuid4()
    cust_token = await _login(client, PHONE_CUST)
    agent_token = await _login(client, PHONE_AGENT)

    async with db_session_factory() as s:
        agent_user = (
            await s.execute(select(User).where(User.phone == PHONE_AGENT))
        ).scalar_one()
        await set_role(s, agent_user, UserRole.AGENT)
        cust_user = (
            await s.execute(select(User).where(User.phone == PHONE_CUST))
        ).scalar_one()
        await set_role(s, cust_user, UserRole.ADMIN)  # reuse customer as admin for assign step
        cust_user.admin_level = AdminLevel.OWNER
        await s.commit()
        agent_user_id = agent_user.id

    admin_headers = {"Authorization": f"Bearer {cust_token}"}
    agent_headers = {"Authorization": f"Bearer {agent_token}"}

    r = await client.post(
        "/orders",
        headers=admin_headers,
        json={"market_id": str(market_id), "items": [{"description": "pepper"}]},
    )
    assert r.status_code == 201, r.text
    order_id = r.json()["id"]

    r = await client.post(
        f"/orders/{order_id}/assign-agent",
        headers=admin_headers,
        json={"agent_id": str(agent_user_id)},
    )
    assert r.status_code == 200, r.text

    return order_id, admin_headers, agent_headers


@pytest.mark.asyncio
async def test_customer_and_agent_can_post_and_read_messages(client, db_session_factory):
    order_id, cust_headers, agent_headers = await _setup_order(client, db_session_factory)

    r = await client.post(
        f"/orders/{order_id}/messages", headers=cust_headers,
        json={"text": "Hi, is the market busy today?"},
    )
    assert r.status_code == 201, r.text
    assert r.json()["text"] == "Hi, is the market busy today?"

    r = await client.post(
        f"/orders/{order_id}/messages", headers=agent_headers,
        json={"text": "Not too bad, heading in now."},
    )
    assert r.status_code == 201, r.text

    r = await client.post(
        f"/orders/{order_id}/messages", headers=agent_headers,
        json={"image_url": "https://res.cloudinary.com/y0vuqbu5/image/upload/v1/pepper.jpg", "photo_taken_at": "2026-11-28T10:00:00Z"},
    )
    assert r.status_code == 201, r.text
    assert r.json()["image_url"].endswith("pepper.jpg")

    # Both participants see the full thread, oldest first.
    r = await client.get(f"/orders/{order_id}/messages", headers=cust_headers)
    assert r.status_code == 200, r.text
    texts = [m["text"] for m in r.json()]
    assert texts == [
        "Hi, is the market busy today?", "Not too bad, heading in now.", None,
    ]

    r = await client.get(f"/orders/{order_id}/messages", headers=agent_headers)
    assert r.status_code == 200, r.text
    assert len(r.json()) == 3


@pytest.mark.asyncio
async def test_someone_who_is_both_customer_and_agent_gets_two_separate_inboxes(client, db_session_factory):
    """An agent also shops for themselves. Their agent inbox must hold only the orders they are shopping for others,
    never their own shopping lists; the customer inbox is the reverse."""
    order_id, cust_headers, agent_headers = await _setup_order(client, db_session_factory)  # the agent shops for someone
    await client.post(f"/orders/{order_id}/messages", headers=cust_headers, json={"text": "Please get pepper"})

    # The same person, shopping for themselves (the agent role keeps its customer side).
    r = await client.post("/orders", headers=agent_headers, json={"market_id": str(uuid.uuid4()), "items": [{"description": "rice"}]})
    assert r.status_code == 201, r.text
    own_order = r.json()["id"]
    r = await client.post(f"/orders/{own_order}/messages", headers=agent_headers, json={"text": "My own list: rice"})
    assert r.status_code == 201, r.text

    as_agent = (await client.get("/chat/conversations?as_role=agent", headers=agent_headers)).json()
    assert [c["order_id"] for c in as_agent] == [order_id]          # only the order they are shopping for someone

    as_customer = (await client.get("/chat/conversations?as_role=customer", headers=agent_headers)).json()
    assert [c["order_id"] for c in as_customer] == [own_order]      # only their own shopping

    both = (await client.get("/chat/conversations", headers=agent_headers)).json()
    assert {c["order_id"] for c in both} == {order_id, own_order}   # no filter: unchanged behaviour

    assert (await client.get("/chat/conversations?as_role=banker", headers=agent_headers)).status_code == 422


@pytest.mark.asyncio
async def test_photos_must_be_live_camera_photos_with_a_time_and_may_carry_a_place(client, db_session_factory):
    order_id, cust_headers, agent_headers = await _setup_order(client, db_session_factory)
    url = "https://res.cloudinary.com/y0vuqbu5/image/upload/v1/pepper.jpg"
    post = lambda body: client.post(f"/orders/{order_id}/messages", headers=agent_headers, json=body)

    assert (await post({"image_url": url})).status_code == 422                            # no time: not a live photo
    assert (await post({"image_url": url, "photo_taken_at": "2026-11-28T10:00:00Z", "photo_latitude": 9.06})).status_code == 422   # half a location
    assert (await post({"text": "hi", "photo_taken_at": "2026-11-28T10:00:00Z"})).status_code == 422   # details need a photo
    assert (await post({"image_url": url, "photo_taken_at": "2026-11-28T10:00:00Z", "photo_latitude": 95, "photo_longitude": 7.4})).status_code == 422

    ok = await post({"image_url": url, "photo_taken_at": "2026-11-28T10:00:00Z", "photo_latitude": 9.0645, "photo_longitude": 7.4833, "photo_accuracy_m": 12.5})
    assert ok.status_code == 201, ok.text
    assert ok.json()["photo_latitude"] == 9.0645 and ok.json()["photo_taken_at"].startswith("2026-11-28T10:00:00")

    # Location unavailable (poor signal) still sends; the missing place is visible to the reader.
    no_place = await post({"image_url": url, "photo_taken_at": "2026-11-28T10:01:00Z"})
    assert no_place.status_code == 201 and no_place.json()["photo_latitude"] is None

    listed = (await client.get(f"/orders/{order_id}/messages", headers=cust_headers)).json()
    assert [m["photo_latitude"] for m in listed] == [9.0645, None]
    assert all(m["created_at"] for m in listed)                                              # the server's own receive time


@pytest.mark.asyncio
async def test_non_participant_forbidden(client, db_session_factory):
    order_id, cust_headers, _agent_headers = await _setup_order(client, db_session_factory)
    outsider_token = await _login(client, PHONE_OUTSIDER)
    outsider_headers = {"Authorization": f"Bearer {outsider_token}"}

    r = await client.post(
        f"/orders/{order_id}/messages", headers=outsider_headers, json={"text": "hi"},
    )
    assert r.status_code == 403, r.text

    r = await client.get(f"/orders/{order_id}/messages", headers=outsider_headers)
    assert r.status_code == 403, r.text

    # Sanity: the actual participant still isn't blocked by the above.
    r = await client.get(f"/orders/{order_id}/messages", headers=cust_headers)
    assert r.status_code == 200, r.text


@pytest.mark.asyncio
async def test_message_requires_text_or_image(client, db_session_factory):
    order_id, cust_headers, _agent_headers = await _setup_order(client, db_session_factory)
    r = await client.post(
        f"/orders/{order_id}/messages", headers=cust_headers, json={},
    )
    assert r.status_code == 422, r.text
