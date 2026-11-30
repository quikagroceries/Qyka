"""Running a hub: shopkeepers apply in the Qyka Hub app (full form with their
stall and two guarantors), our team approves, and the hub only takes
drop-offs once the shopkeeper finishes the setup checklist. The Hub app's
sign-in only reaches people who run, or have applied to run, a hub."""

import pytest
from sqlalchemy import select

from app.auth.models import User
from app.hubs.models import Hub
from tests.test_applications_flow import PHOTO, _agent_form, _confirm_guarantors, _market, _upload
from tests.test_admin_ops import _owner

PHONE = "+2348077770001"
HUB = {"app": "hub"}


async def _hub_apply_sign_in(client, phone=PHONE):
    """A new applicant proves their number from the Hub app's "Apply" path."""
    r = await client.post("/auth/request-otp", json={"identifier": phone, **HUB, "purpose": "apply"})
    assert r.status_code == 200, r.text
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": r.json()["dev_otp"], **HUB, "purpose": "apply"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _shopkeeper_form(client, h, market_id, **stall):
    form = await _agent_form(client, h, market_id, phone="807 777 0001")
    form["agreements"] = {"engagement": True, "custody": True, "conduct": True}
    form["stall"] = {
        "name": "Mama Tunde Provisions", "goods": "Provisions and grains", "location": "Line 4, opposite the mosque",
        "years": "3-5", "storage": "Lockable shelf at the back, off the floor",
        "photos": {"front": await _upload(client, h, "stall_photo"), "inside": await _upload(client, h, "stall_photo")},
        **stall,
    }
    return form


async def _applied(client, db_session_factory):
    h = await _hub_apply_sign_in(client)
    market_id = await _market(db_session_factory)
    r = await client.post("/agent-applications", headers=h, json={"kind": "shopkeeper", "market_id": str(market_id)})
    assert r.status_code == 201, r.text
    app_id = r.json()["id"]
    r = await client.put(f"/agent-applications/{app_id}/form", headers=h, json=await _shopkeeper_form(client, h, market_id))
    assert r.status_code == 200, r.text
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 200, r.text
    return h, app_id, market_id


# --- signing in to the Hub app -----------------------------------------------------


@pytest.mark.asyncio
async def test_hub_sign_in_refuses_strangers_without_making_an_account(client, db_session_factory):
    r = await client.post("/auth/request-otp", json={"identifier": "+2348077779999", **HUB, "purpose": "sign_in"})
    assert r.status_code == 403 and "Apply to run a hub" in r.json()["detail"]
    # verify can't be used to slip past it either (and no account appears)
    r = await client.post("/auth/verify-otp", json={"identifier": "+2348077779999", "code": "123456", **HUB, "purpose": "sign_in"})
    assert r.status_code in (400, 403)
    async with db_session_factory() as s:
        assert (await s.execute(select(User).where(User.phone == "+2348077779999"))).scalar_one_or_none() is None
    # the main app is unaffected
    r = await client.post("/auth/request-otp", json={"identifier": "+2348077779999"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_applying_is_by_phone_and_applicants_can_then_sign_in(client, db_session_factory):
    r = await client.post("/auth/request-otp", json={"identifier": "mama@example.com", **HUB, "purpose": "apply"})
    assert r.status_code == 422 and "phone number" in r.json()["detail"]

    h = await _hub_apply_sign_in(client)
    # Verified but not applied yet: the sign-in door is still shut.
    r = await client.post("/auth/request-otp", json={"identifier": PHONE, **HUB, "purpose": "sign_in"})
    assert r.status_code == 403
    r = await client.post("/agent-applications", headers=h, json={"kind": "shopkeeper"})
    assert r.status_code == 201 and r.json()["status"] == "draft"
    # With a registration started they come back through the normal sign-in.
    r = await client.post("/auth/request-otp", json={"identifier": PHONE, **HUB, "purpose": "sign_in"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_the_website_form_points_shopkeepers_to_the_hub_app(client, db_session_factory):
    market_id = await _market(db_session_factory)
    r = await client.post("/agent-applications/public", json={
        "kind": "shopkeeper", "full_name": "Mama Tunde", "phone": "08035550001", "market_id": str(market_id),
    })
    assert r.status_code == 422 and "Qyka Hub app" in r.text


# --- the form ----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_submitting_needs_the_stall_and_the_custody_terms(client, db_session_factory):
    h = await _hub_apply_sign_in(client)
    market_id = await _market(db_session_factory)
    app_id = (await client.post("/agent-applications", headers=h, json={"kind": "shopkeeper"})).json()["id"]
    form = await _agent_form(client, h, market_id, phone="807 777 0001")  # an agent's form: no stall, wrong terms
    form["stall"] = {"photos": {"front": await _upload(client, h, "stall_photo")}, "years": "ages"}
    await client.put(f"/agent-applications/{app_id}/form", headers=h, json=form)
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 422
    errors = r.json()["detail"]["errors"]
    assert {"stall_name", "stall_goods", "stall_location", "stall_years", "stall_storage", "stall_photos", "agree_custody"} <= set(errors)
    assert "agree_payment" not in errors


# --- approval and setup --------------------------------------------------------------


@pytest.mark.asyncio
async def test_approved_hub_goes_live_only_after_setup(client, db_session_factory):
    h, app_id, market_id = await _applied(client, db_session_factory)
    owner = await _owner(client, db_session_factory)

    # The admin sees the stall photos, and needs both guarantors confirmed.
    detail = (await client.get(f"/agent-applications/{app_id}", headers=owner)).json()
    assert {d["label"] for d in detail["documents"]} >= {"stall_photo:front", "stall_photo:inside"}
    assert detail["application"]["area"] == "Mama Tunde Provisions"
    r = await client.post(f"/agent-applications/{app_id}/approve", headers=owner, json={})
    assert r.status_code in (409, 422)
    await _confirm_guarantors(client, owner, app_id)
    r = await client.post(f"/agent-applications/{app_id}/approve", headers=owner, json={})
    assert r.status_code == 200, r.text

    # A hub named after their stall, not yet taking drop-offs.
    hubs = (await client.get("/admin/hubs", headers=owner)).json()
    mine = next(x for x in hubs if x["market_id"] == str(market_id))
    assert (mine["name"], mine["is_live"], mine["setup_completed_at"]) == ("Mama Tunde Provisions", False, None)
    assert (await client.get(f"/hubs?market_id={market_id}", headers=h)).json() == []

    # The invite is recorded when our team sends it.
    r = await client.post(f"/admin/hubs/{mine['id']}/invite-sent", headers=owner)
    assert r.status_code == 200 and r.json()["invite_sent_at"]

    # The checklist: refused until the photo and bank are in, and the walkthrough is done.
    setup = (await client.get("/hubs/me/setup", headers=h)).json()
    assert (setup["hub_name"], setup["photo"], setup["bank"], setup["done"]) == ("Mama Tunde Provisions", False, False, False)
    r = await client.post("/hubs/me/setup", headers=h, json={"understood": False})
    assert r.status_code == 422 and set(r.json()["detail"]["errors"]) == {"photo", "bank", "understood"}
    assert (await client.patch("/auth/me", headers=h, json={"avatar_url": PHOTO})).status_code == 200
    assert (await client.put("/payouts/account", headers=h, json={"bank_code": "058", "account_number": "0123456789"})).status_code == 200
    r = await client.post("/hubs/me/setup", headers=h, json={"understood": True})
    assert r.status_code == 200 and r.json()["done"] is True

    # Live: agents can now pick it.
    listed = (await client.get(f"/hubs?market_id={market_id}", headers=h)).json()
    assert [x["name"] for x in listed] == ["Mama Tunde Provisions"]
    assert (await client.get("/hubs/me", headers=h)).json()["setup_completed_at"]


@pytest.mark.asyncio
async def test_a_new_shopkeeper_on_a_hub_sets_it_up_again(client, db_session_factory):
    from tests.conftest import make_hub

    market_id = await _market(db_session_factory)
    _, hub_id = await make_hub(client, db_session_factory, market_id, phone="+2348077770050")
    owner = await _owner(client, db_session_factory)
    r = await client.post(f"/admin/hubs/{hub_id}/replace-shopkeeper", headers=owner, json={"full_name": "Iya Bisi", "phone": "08077770051"})
    assert r.status_code == 200, r.text
    assert (r.json()["is_live"], r.json()["setup_completed_at"], r.json()["invite_sent_at"]) == (False, None, None)
    async with db_session_factory() as s:
        assert (await s.get(Hub, hub_id)).setup_completed_at is None
