"""An admin sends a registration back pointing at the exact parts to fix; the
applicant sees each one with its reason, and can only send it in again once
every one of those parts has actually changed."""
import pytest
from sqlalchemy import select

from app.notifications.models import Notification
from tests.test_applications_flow import _owner, _sent_in, _upload


async def _form(client, h, app_id):
    return (await client.get(f"/agent-applications/{app_id}/form", headers=h)).json()


@pytest.mark.asyncio
async def test_the_admin_sees_what_can_be_flagged_and_flags_parts_with_reasons(client, db_session_factory):
    h, app_id, _ = await _sent_in(client, db_session_factory)
    owner = await _owner(client, db_session_factory)

    detail = (await client.get(f"/agent-applications/{app_id}", headers=owner)).json()
    keys = [f["key"] for f in detail["flaggable"]]
    assert "selfie" in keys and "g2_phone" in keys and "account_number" not in keys   # agents have no bank step

    url = f"/agent-applications/{app_id}/request-changes"
    assert (await client.post(url, headers=owner, json={"fields": {"bank": "x"}})).status_code == 422   # not on this form
    assert (await client.post(url, headers=owner, json={"fields": {"selfie": ""}})).status_code == 422  # say why
    r = await client.post(url, headers=owner, json={"fields": {
        "selfie": "Your face is hidden by a cap", "g1_phone": "This number didn't answer our calls",
    }})                                                                       # no note needed with flags
    assert r.status_code == 200 and r.json()["status"] == "changes_requested"
    assert r.json()["flags"] == {"selfie": "Your face is hidden by a cap", "g1_phone": "This number didn't answer our calls"}

    me = (await client.get("/auth/me", headers=h)).json()
    assert me["applications"][0]["flags"]["selfie"] == "Your face is hidden by a cap"
    async with db_session_factory() as s:
        note = (await s.execute(select(Notification).where(Notification.kind == "application_changes_requested"))).scalar_one()
        assert "fix 2 things" in note.message and "Edit profile" in note.message


@pytest.mark.asyncio
async def test_sending_it_again_needs_every_flagged_part_changed(client, db_session_factory):
    h, app_id, _ = await _sent_in(client, db_session_factory)
    owner = await _owner(client, db_session_factory)
    await client.post(f"/agent-applications/{app_id}/request-changes", headers=owner, json={
        "fields": {"selfie": "Too dark", "g1_phone": "Didn't answer"}, "note": "Nearly there!",
    })

    # nothing changed: both come back, with the admin's reason
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 422
    errors = r.json()["detail"]["errors"]
    assert errors == {"selfie": "Please change this: Too dark", "g1_phone": "Please change this: Didn't answer"}

    # fix one: only the other is left (and the app is only told about that one now)
    form = await _form(client, h, app_id)
    await client.put(f"/agent-applications/{app_id}/form", headers=h, json={**form, "selfie": await _upload(client, h, "selfie")})
    me = (await client.get("/auth/me", headers=h)).json()
    assert me["applications"][0]["flags"] == {"g1_phone": "Didn't answer"}
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 422 and set(r.json()["detail"]["errors"]) == {"g1_phone"}

    # fix the other: it goes in, and the flags are gone
    form = await _form(client, h, app_id)
    form["guarantors"][0]["phone"] = "08035550199"
    await client.put(f"/agent-applications/{app_id}/form", headers=h, json=form)
    r = await client.post(f"/agent-applications/{app_id}/submit", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "pending" and r.json()["flags"] is None and r.json()["review_note"] is None


@pytest.mark.asyncio
async def test_a_note_alone_still_works_and_blocks_nothing(client, db_session_factory):
    h, app_id, _ = await _sent_in(client, db_session_factory)
    owner = await _owner(client, db_session_factory)
    r = await client.post(f"/agent-applications/{app_id}/request-changes", headers=owner, json={"note": "Call us first"})
    assert r.status_code == 200 and r.json()["flags"] is None
    assert (await client.post(f"/agent-applications/{app_id}/submit", headers=h)).status_code == 200


def test_a_drivers_licence_number_is_12_letters_and_digits():
    from app.agent_applications.forms import licence_ok

    assert licence_ok("ABC12345DE67") and licence_ok("abc-12345 de67")
    assert not licence_ok("12") and not licence_ok("ABC12345DE6") and not licence_ok("ABC12345DE678")
    assert not licence_ok("ABCDEFGHIJKL") and not licence_ok("123456789012") and not licence_ok(None)
