"""Applying to be an agent or rider in the app: a draft kept on the server
(encrypted), private ID uploads, strict sending-in, and the admin's three
outcomes (approve, ask for changes, reject)."""

import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.agent_applications.models import AgentApplication
from app.auth.models import RoleGrant, User
from app.core import roles
from app.core.config import settings
from app.core.crypto import decrypt_json, encrypt_json
from app.core.enums import ApplicationKind, ApplicationStatus, GrantStatus, UserRole
from app.kyc.models import KycUpload
from app.markets.models import Agent, Market
from app.notifications.models import Notification
from app.riders.models import Rider
from tests.test_admin_ops import _owner

PHONE = "+2348011110001"
PHOTO = "https://res.cloudinary.com/y0vuqbu5/image/upload/v1/test.jpg"


# --- helpers ----------------------------------------------------------------------


async def _sign_in(client, phone=PHONE):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": r.json()["dev_otp"]})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _market(db_session_factory):
    async with db_session_factory() as s:
        m = Market(name=f"M{uuid.uuid4().hex[:6]}", city="Lagos", state="Lagos")
        s.add(m)
        await s.commit()
        return m.id


async def _upload(client, h, purpose, *, confirm=True):
    r = await client.post("/kyc-uploads", headers=h, json={"purpose": purpose})
    assert r.status_code == 201, r.text
    uid = r.json()["id"]
    if confirm:
        r = await client.post(f"/kyc-uploads/{uid}/confirm", headers=h, json={"url": PHOTO})
        assert r.status_code == 200, r.text
    return uid


async def _agent_form(client, h, market_id, **over):
    form = {
        "full_name": "Ada Obi", "phone": "801 111 0001", "email": "ada@example.com",
        "address": "12 Allen Avenue, Ikeja", "address_proof": await _upload(client, h, "address_proof"),
        "nin": "12345678901", "id_document": await _upload(client, h, "id_document"),
        "selfie": await _upload(client, h, "selfie"), "market_id": str(market_id),
        "guarantors": [
            {"name": "Uncle Emeka", "phone": "802 222 3333", "relationship": "Uncle", "address": "5 Palm Close",
             "address_proof": await _upload(client, h, "guarantor_address_proof")},
            {"name": "Mrs Bello", "phone": "803 333 4444", "relationship": "Employer", "address": "9 Lake Road",
             "address_proof": await _upload(client, h, "guarantor_address_proof")},
        ],
        "agreements": {"engagement": True, "payment": True, "conduct": True},
        "signature": {"name": "Ada Obi", "date": "26/11/26", "agree_all": True},
    }
    form.update(over)
    return form


async def _draft(client, h, kind="agent", market_id=None):
    r = await client.post("/agent-applications", headers=h, json={"kind": kind, "market_id": str(market_id) if market_id else None})
    assert r.status_code in (200, 201), r.text
    return r.json()


async def _confirm_guarantors(client, owner, application_id):
    """The phone calls our team makes: both guarantors confirmed (approval needs it)."""
    for slot in (1, 2):
        r = await client.post(f"/agent-applications/{application_id}/guarantors/{slot}/calls", headers=owner, json={"outcome": "confirmed", "note": "Knows them well"})
        assert r.status_code == 200, r.text


async def _sent_in(client, db_session_factory, h=None, kind="agent"):
    """A signed-in applicant with a complete, submitted agent application."""
    h = h or await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, kind, market_id)
    r = await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=await _agent_form(client, h, market_id))
    assert r.status_code == 200, r.text
    r = await client.post(f"/agent-applications/{app['id']}/submit", headers=h)
    assert r.status_code == 200, r.text
    return h, app["id"], market_id


# --- starting -------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_starting_creates_a_draft_and_starting_again_returns_the_same_one(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    r1 = await client.post("/agent-applications", headers=h, json={"kind": "agent", "market_id": str(market_id)})
    r2 = await client.post("/agent-applications", headers=h, json={"kind": "agent"})
    assert (r1.status_code, r2.status_code) == (201, 200)
    assert r1.json()["id"] == r2.json()["id"] and r1.json()["status"] == "draft"
    # and it shows on /auth/me so the app knows where they stand
    me = (await client.get("/auth/me", headers=h)).json()
    assert [(a["kind"], a["status"]) for a in me["applications"]] == [("agent", "draft")]


@pytest.mark.asyncio
async def test_shopkeepers_cannot_apply(client):
    h = await _sign_in(client)
    r = await client.post("/agent-applications", headers=h, json={"kind": "shopkeeper"})
    assert r.status_code == 422 and "Hubs are set up by Qyka" in r.json()["detail"]


@pytest.mark.asyncio
async def test_you_cannot_apply_for_a_role_you_already_hold_or_clash_with(client, db_session_factory):
    h = await _sign_in(client)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        await roles.grant(s, user=u, role=UserRole.AGENT)
        await s.commit()
    r = await client.post("/agent-applications", headers=h, json={"kind": "agent"})
    assert r.status_code == 409 and "already an agent" in r.json()["detail"]
    r = await client.post("/agent-applications", headers=h, json={"kind": "rider"})
    assert r.status_code == 409 and "already belongs to an agent account" in r.json()["detail"]


@pytest.mark.asyncio
async def test_the_websites_one_step_application_still_goes_straight_to_review(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    r = await client.post("/agent-applications", headers=h, json={"market_id": str(market_id), "note": "I run a stall"})
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert r.json()["has_form"] is False                                          # nothing but the summary to go on


# --- the applicant's own phone number is the one they signed in with ---------------------------


@pytest.mark.asyncio
async def test_the_applicants_phone_is_always_the_one_they_signed_in_with(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, market_id=market_id)
    url = f"/agent-applications/{app['id']}/form"

    # Someone else's number is refused, in the same shape as any other form error.
    r = await client.put(url, headers=h, json=await _agent_form(client, h, market_id, phone="0803 999 8888"))
    assert r.status_code == 422
    assert "phone" in r.json()["detail"]["errors"]

    # Written another way, their own number is fine; left empty, it is filled in for them.
    ok = await client.put(url, headers=h, json=await _agent_form(client, h, market_id, phone="0801 111 0001"))
    assert ok.status_code == 200 and ok.json()["phone"] == "+2348011110001"
    blank = await client.put(url, headers=h, json=await _agent_form(client, h, market_id, phone=""))
    assert blank.status_code == 200 and blank.json()["phone"] == "+2348011110001"
    assert (await client.get(url, headers=h)).json()["phone"] == "+2348011110001"


# --- the saved form is private ---------------------------------------------------------------


@pytest.mark.asyncio
async def test_the_form_is_saved_encrypted_and_read_back_by_its_owner(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, market_id=market_id)
    form = await _agent_form(client, h, market_id)
    r = await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=form)
    assert r.status_code == 200
    assert r.json()["full_name"] == "Ada Obi" and r.json()["phone"] == "+2348011110001"   # summary columns, normalised

    got = (await client.get(f"/agent-applications/{app['id']}/form", headers=h)).json()
    assert got["nin"] == "12345678901" and got["guarantors"][0]["name"] == "Uncle Emeka"

    async with db_session_factory() as s:
        row = (await s.execute(select(AgentApplication))).scalar_one()
        for secret in ("12345678901", "Uncle Emeka", "12 Allen Avenue", "ada@example.com"):
            assert secret not in row.form_encrypted          # ciphertext, not plaintext
        assert decrypt_json(row.form_encrypted)["nin"] == "12345678901"


@pytest.mark.asyncio
async def test_a_half_finished_draft_saves_fine(client, db_session_factory):
    h = await _sign_in(client)
    app = await _draft(client, h)
    r = await client.put(f"/agent-applications/{app['id']}/form", headers=h, json={"full_name": "Ada"})
    assert r.status_code == 200
    got = (await client.get(f"/agent-applications/{app['id']}/form", headers=h)).json()
    assert got["full_name"] == "Ada" and got["nin"] is None and len(got["guarantors"]) == 2


@pytest.mark.asyncio
async def test_nobody_else_can_read_or_change_your_form(client, db_session_factory):
    h = await _sign_in(client)
    app = await _draft(client, h)
    other = await _sign_in(client, "+2348022220002")
    assert (await client.get(f"/agent-applications/{app['id']}/form", headers=other)).status_code == 404
    assert (await client.put(f"/agent-applications/{app['id']}/form", headers=other, json={})).status_code == 404
    assert (await client.post(f"/agent-applications/{app['id']}/submit", headers=other)).status_code == 404
    assert (await client.get(f"/agent-applications/{app['id']}", headers=h)).status_code == 403   # admins only


def test_encryption_round_trips_and_keys_can_rotate(monkeypatch):
    from cryptography.fernet import Fernet

    old, new = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    monkeypatch.setattr(settings, "kyc_encryption_key", old)
    token = encrypt_json({"nin": "12345678901"})
    monkeypatch.setattr(settings, "kyc_encryption_key", f"{new},{old}")      # new first: encrypts with it
    assert decrypt_json(token) == {"nin": "12345678901"}                     # old data still readable
    assert decrypt_json(encrypt_json({"a": 1})) == {"a": 1}
    monkeypatch.setattr(settings, "kyc_encryption_key", new)                  # old key gone
    with pytest.raises(Exception):
        decrypt_json(token)


# --- sending it in -----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_sending_in_an_empty_form_lists_every_problem_by_field(client):
    h = await _sign_in(client)
    app = await _draft(client, h)
    r = await client.post(f"/agent-applications/{app['id']}/submit", headers=h)
    assert r.status_code == 422
    errors = r.json()["detail"]["errors"]
    for field in ("full_name", "phone", "email", "address", "address_proof", "nin", "id_document", "selfie",
                  "market_id", "g1_name", "g1_phone", "g2_address_proof", "agree_engagement",
                  "agree_payment", "agree_conduct", "signature", "date", "agree_all"):
        assert field in errors, field


@pytest.mark.asyncio
async def test_each_rule_is_enforced(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, market_id=market_id)

    async def problems(**over):
        form = await _agent_form(client, h, market_id, **over)
        await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=form)
        r = await client.post(f"/agent-applications/{app['id']}/submit", headers=h)
        return r.json()["detail"]["errors"] if r.status_code == 422 else {}

    assert (await problems(nin="1234"))["nin"] == "A NIN is exactly 11 digits"
    bad = await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=await _agent_form(client, h, market_id, phone="12345"))
    assert bad.status_code == 422 and "phone" in bad.json()["detail"]["errors"]   # refused at save: it isn't their number
    assert "email" in await problems(email="nope")
    assert (await problems(signature={"name": "Someone Else", "date": "26/11/26", "agree_all": True}))["signature"].startswith("Type your full name")
    assert "date" in await problems(signature={"name": "Ada Obi", "date": "31/02/26", "agree_all": True})
    own = await problems(guarantors=[
        {"name": "A", "phone": "801 111 0001", "relationship": "x", "address": "y", "address_proof": await _upload(client, h, "guarantor_address_proof")},
        {"name": "B", "phone": "803 333 4444", "relationship": "x", "address": "y", "address_proof": await _upload(client, h, "guarantor_address_proof")},
    ])
    assert "your own number" in own["g1_phone"]                              # a guarantor can't be the applicant
    same = await problems(guarantors=[
        {"name": "A", "phone": "802 222 3333", "relationship": "x", "address": "y", "address_proof": await _upload(client, h, "guarantor_address_proof")},
        {"name": "B", "phone": "0802 222 3333", "relationship": "x", "address": "y", "address_proof": await _upload(client, h, "guarantor_address_proof")},
    ])
    assert "different numbers" in same["g2_phone"]                           # same number written two ways
    assert await problems() == {}                                            # and a good form goes through


@pytest.mark.asyncio
async def test_photos_must_be_your_own_finished_uploads_of_the_right_kind(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, market_id=market_id)
    other = await _sign_in(client, "+2348022220002")
    theirs = await _upload(client, other, "id_document")                    # someone else's upload
    unfinished = await _upload(client, h, "id_document", confirm=False)      # never confirmed
    wrong_kind = await _upload(client, h, "selfie")                          # a selfie where an ID belongs
    for bad in (theirs, unfinished, wrong_kind, str(uuid.uuid4()), "not-an-id"):
        form = await _agent_form(client, h, market_id, id_document=bad)
        await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=form)
        r = await client.post(f"/agent-applications/{app['id']}/submit", headers=h)
        assert r.status_code == 422 and "id_document" in r.json()["detail"]["errors"], bad


@pytest.mark.asyncio
async def test_a_sent_in_application_is_pending_and_locked(client, db_session_factory):
    h, app_id, _ = await _sent_in(client, db_session_factory)
    r = await client.put(f"/agent-applications/{app_id}/form", headers=h, json={"full_name": "Changed"})
    assert r.status_code == 409
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 409
    mine = (await client.get("/agent-applications/me", headers=h)).json()
    assert mine[0]["status"] == "pending" and mine[0]["submitted_at"] is not None
    assert "form" not in mine[0] and "nin" not in str(mine[0])               # the listing never carries the form
    # until reviewed they are still turned away, and told why
    r = await client.get("/agent/summary", headers=h)
    assert r.status_code == 403 and r.headers["X-Qyka-Reason"] == "application_pending"


@pytest.mark.asyncio
async def test_withdrawing_closes_it_and_lets_them_start_again(client, db_session_factory):
    h = await _sign_in(client)
    app = await _draft(client, h)
    r = await client.post(f"/agent-applications/{app['id']}/withdraw", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "withdrawn"
    assert (await client.post(f"/agent-applications/{app['id']}/withdraw", headers=h)).status_code == 409
    again = await _draft(client, h)
    assert again["id"] != app["id"] and again["status"] == "draft"


# --- the admin's three outcomes -----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_approving_makes_them_an_agent_with_everything_set_up(client, db_session_factory):
    h, app_id, market_id = await _sent_in(client, db_session_factory)
    owner = await _owner(client, db_session_factory)
    await _confirm_guarantors(client, owner, app_id)
    r = await client.post(f"/agent-applications/{app_id}/approve", headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "approved"

    me = (await client.get("/auth/me", headers=h)).json()
    assert me["active_role"] == "agent"
    assert {"role": "agent", "status": "active"} in me["roles"] and {"role": "customer", "status": "active"} in me["roles"]
    assert (await client.get("/agent/summary", headers=h)).status_code == 200      # same token, now allowed
    async with db_session_factory() as s:
        agent = (await s.execute(select(Agent))).scalar_one()
        assert agent.assigned_market_id == market_id and agent.on_duty is True
        grant = (await s.execute(select(RoleGrant).where(RoleGrant.role == UserRole.AGENT))).scalar_one()
        assert str(grant.application_id) == app_id
        note = (await s.execute(select(Notification).where(Notification.kind == "application_approved"))).scalar_one()
        assert "approved" in note.message


@pytest.mark.asyncio
async def test_asking_for_changes_sends_it_back_to_be_fixed_and_resent(client, db_session_factory):
    h, app_id, market_id = await _sent_in(client, db_session_factory)
    owner = await _owner(client, db_session_factory)
    r = await client.post(f"/agent-applications/{app_id}/request-changes", headers=owner, json={})
    assert r.status_code == 422                                                   # a note is required
    r = await client.post(f"/agent-applications/{app_id}/request-changes", headers=owner,
                          json={"note": "Your selfie is blurry"})
    assert r.status_code == 200 and r.json()["status"] == "changes_requested"

    me = (await client.get("/auth/me", headers=h)).json()
    assert me["applications"][0]["status"] == "changes_requested"
    assert me["applications"][0]["review_note"] == "Your selfie is blurry"
    assert (await client.get("/agent/summary", headers=h)).headers["X-Qyka-Reason"] == "registration_incomplete"

    fixed = await _upload(client, h, "selfie")
    r = await client.put(f"/agent-applications/{app_id}/form", headers=h, json={**(await client.get(f"/agent-applications/{app_id}/form", headers=h)).json(), "selfie": fixed})
    assert r.status_code == 200
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "pending" and r.json()["review_note"] is None

    await _confirm_guarantors(client, owner, app_id)
    r = await client.post(f"/agent-applications/{app_id}/approve", headers=owner)
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_rejecting_needs_a_reason_and_starts_a_waiting_period(client, db_session_factory):
    h, app_id, _ = await _sent_in(client, db_session_factory)
    owner = await _owner(client, db_session_factory)
    assert (await client.post(f"/agent-applications/{app_id}/reject", headers=owner, json={})).status_code == 422
    r = await client.post(f"/agent-applications/{app_id}/reject", headers=owner, json={"note": "NIN does not match the photo"})
    assert r.status_code == 200 and r.json()["status"] == "rejected"
    assert (await client.get("/agent-applications/me", headers=h)).json()[0]["review_note"] == "NIN does not match the photo"
    r = await client.post("/agent-applications", headers=h, json={"kind": "agent"})
    assert r.status_code == 409 and "You can apply again on" in r.json()["detail"]

    # the waiting period is an owner setting; once it has passed they may start again
    async with db_session_factory() as s:
        row = (await s.execute(select(AgentApplication))).scalar_one()
        row.reviewed_at = datetime.now(timezone.utc) - timedelta(days=31)
        await s.commit()
    assert (await client.post("/agent-applications", headers=h, json={"kind": "agent"})).status_code == 201


@pytest.mark.asyncio
async def test_a_one_step_application_can_still_be_rejected_without_a_note(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    r = await client.post("/agent-applications", headers=h, json={"market_id": str(market_id)})
    owner = await _owner(client, db_session_factory)
    r = await client.post(f"/agent-applications/{r.json()['id']}/reject", headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "rejected"


@pytest.mark.asyncio
async def test_admins_see_the_form_and_documents_but_never_drafts(client, db_session_factory):
    h, app_id, _ = await _sent_in(client, db_session_factory)
    draft_h = await _sign_in(client, "+2348033330003")
    await _draft(client, draft_h)
    owner = await _owner(client, db_session_factory)

    listed = (await client.get("/agent-applications", headers=owner)).json()
    assert [a["id"] for a in listed] == [app_id]                                  # the draft isn't there
    assert listed[0]["has_form"] is True                                          # there is a form to review

    detail = (await client.get(f"/agent-applications/{app_id}", headers=owner)).json()
    assert detail["form"]["nin"] == "12345678901" and detail["application"]["status"] == "pending"
    assert {d["label"] for d in detail["documents"]} >= {"address_proof", "id_document", "selfie", "guarantor_1_address_proof"}
    assert all(d["url"] for d in detail["documents"])
    # opening someone's ID is audited
    from app.admin.audit import AdminAuditLog
    async with db_session_factory() as s:
        actions = [a.action for a in (await s.execute(select(AdminAuditLog))).scalars()]
        assert "application.view" in actions


@pytest.mark.asyncio
async def test_a_rider_applies_with_a_vehicle_and_becomes_a_rider(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, "rider", market_id)
    form = await _agent_form(client, h, market_id, agreements={"engagement": True, "job": True, "conduct": True})
    form.update({
        "emergency_contact": {"name": "Mum", "phone": "804 444 5555", "relationship": "Mother"},
        "vehicle": {"type": "bicycle", "photos": {a: await _upload(client, h, "vehicle_photo")
                                                  for a in ("front", "back", "left", "right", "carrier")}},
        "areas": "Ikeja, Maryland", "bank": {"bank_name": "GTBank", "account_number": "0123456789", "account_name": "Ada Obi"},
    })
    await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=form)
    r = await client.post(f"/agent-applications/{app['id']}/submit", headers=h)
    assert r.status_code == 200, r.text

    owner = await _owner(client, db_session_factory)
    await _confirm_guarantors(client, owner, app['id'])
    assert (await client.post(f"/agent-applications/{app['id']}/approve", headers=owner)).status_code == 200
    me = (await client.get("/auth/me", headers=h)).json()
    assert me["active_role"] == "rider"
    async with db_session_factory() as s:
        rider = (await s.execute(select(Rider))).scalar_one()
        assert rider.area == "Ikeja, Maryland" and rider.vehicle == "bicycle" and rider.market_id == market_id


@pytest.mark.asyncio
async def test_a_rider_must_photograph_every_angle(client, db_session_factory):
    h = await _sign_in(client)
    market_id = await _market(db_session_factory)
    app = await _draft(client, h, "rider", market_id)
    form = await _agent_form(client, h, market_id, agreements={"engagement": True, "job": True, "conduct": True})
    form.update({
        "emergency_contact": {"name": "Mum", "phone": "804 444 5555", "relationship": "Mother"},
        "vehicle": {"type": "bicycle", "photos": {"front": await _upload(client, h, "vehicle_photo")}},
        "areas": "Ikeja", "bank": {"bank_name": "GTBank", "account_number": "0123456789", "account_name": "Ada Obi"},
    })
    await client.put(f"/agent-applications/{app['id']}/form", headers=h, json=form)
    r = await client.post(f"/agent-applications/{app['id']}/submit", headers=h)
    assert r.status_code == 422 and "vehicle_photos" in r.json()["detail"]["errors"]


# --- private uploads ------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_uploads_are_signed_for_a_private_asset_the_client_cannot_redirect(client, monkeypatch):
    monkeypatch.setattr(settings, "cloudinary_api_key", "key123")
    monkeypatch.setattr(settings, "cloudinary_api_secret", "secret456")
    h = await _sign_in(client)
    r = await client.post("/kyc-uploads", headers=h, json={"purpose": "id_document"})
    body = r.json()
    assert body["mode"] == "signed" and body["type"] == "authenticated" and body["api_key"] == "key123"
    assert "secret456" not in str(body)                                           # the secret never leaves the server
    assert body["public_id"].startswith("kyc/") and body["id"] in body["public_id"]
    # Cloudinary's documented signature: sorted k=v&k=v + secret, SHA-1.
    expected = hashlib.sha1(
        f"public_id={body['public_id']}&timestamp={body['timestamp']}&type=authenticated".encode() + b"secret456"
    ).hexdigest()
    assert body["signature"] == expected


@pytest.mark.asyncio
async def test_you_can_only_confirm_your_own_upload_and_not_too_many_per_hour(client, db_session_factory):
    h = await _sign_in(client)
    other = await _sign_in(client, "+2348022220002")
    uid = await _upload(client, h, "selfie", confirm=False)
    assert (await client.post(f"/kyc-uploads/{uid}/confirm", headers=other, json={"url": PHOTO})).status_code == 404
    # in dev the fallback also refuses a link that isn't on our own Cloudinary account
    r = await client.post(f"/kyc-uploads/{uid}/confirm", headers=h, json={"url": "https://evil.example/x.jpg"})
    assert r.status_code == 422
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        for _ in range(59):
            s.add(KycUpload(user_id=u.id, purpose="selfie", public_id="x"))
        await s.commit()
    assert (await client.post("/kyc-uploads", headers=h, json={"purpose": "selfie"})).status_code == 429


def test_the_admin_viewing_link_expires_and_is_signed(monkeypatch):
    from app.kyc import service

    monkeypatch.setattr(settings, "cloudinary_api_key", "key123")
    monkeypatch.setattr(settings, "cloudinary_api_secret", "secret456")
    url = service.view_url(KycUpload(public_id="kyc/u/1", purpose="selfie"))
    assert "type=authenticated" in url and "signature=" in url and "api_key=key123" in url
    assert "secret456" not in url
    expires = int(dict(p.split("=") for p in url.split("?")[1].split("&"))["expires_at"])
    assert 0 < expires - datetime.now(timezone.utc).timestamp() <= service.VIEW_LINK_SECONDS + 5
