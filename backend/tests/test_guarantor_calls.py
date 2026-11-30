"""Guarantors are confirmed by phone: our team records each call, and a full registration can't be approved until both
are confirmed (an admin may go ahead anyway, but only by writing why)."""

import pytest
from sqlalchemy import select

from app.core.enums import UserRole
from app.markets.models import Agent
from tests.test_admin_audit import _entries
from tests.test_admin_ops import _market as _named_market, _owner
from tests.test_applications_flow import _agent_form, _sent_in, _sign_in


async def _pending(client, db_session_factory):
    h = await _sign_in(client)
    _, application_id, _ = await _sent_in(client, db_session_factory, h)
    return h, application_id, await _owner(client, db_session_factory)


def _call(client, owner, app_id, slot, outcome, note=None):
    return client.post(f"/agent-applications/{app_id}/guarantors/{slot}/calls", headers=owner, json={"outcome": outcome, "note": note})


async def _state(client, owner, app_id):
    return (await client.get(f"/agent-applications/{app_id}", headers=owner)).json()["guarantor_checks"]


@pytest.mark.asyncio
async def test_both_guarantors_must_be_confirmed_before_approval(client, db_session_factory):
    h, aid, owner = await _pending(client, db_session_factory)

    state = await _state(client, owner, aid)
    assert [g["status"] for g in state["guarantors"]] == ["to_call", "to_call"] and state["all_confirmed"] is False
    assert state["guarantors"][0]["phone"] == "+2348021112222" or state["guarantors"][0]["phone"]   # the number to ring is shown

    blocked = await client.post(f"/agent-applications/{aid}/approve", headers=owner)
    assert blocked.status_code == 409 and blocked.json()["detail"]["code"] == "guarantors_not_confirmed"

    assert (await _call(client, owner, aid, 1, "confirmed", "Said he knows her well")).status_code == 200
    still = await client.post(f"/agent-applications/{aid}/approve", headers=owner)          # one of two is not enough
    assert still.status_code == 409

    assert (await _call(client, owner, aid, 2, "confirmed")).status_code == 200
    ok = await client.post(f"/agent-applications/{aid}/approve", headers=owner)
    assert ok.status_code == 200, ok.text
    assert [e.action for e in await _entries(db_session_factory, "application.guarantor_call")]


@pytest.mark.asyncio
async def test_a_call_that_did_not_go_well_is_recorded_and_the_latest_outcome_counts(client, db_session_factory):
    h, aid, owner = await _pending(client, db_session_factory)

    assert (await _call(client, owner, aid, 2, "no_answer")).status_code == 200
    g2 = (await _state(client, owner, aid))["guarantors"][1]
    assert g2["status"] == "unreachable" and g2["attempts"] == 1

    # A decline must say what they said.
    assert (await _call(client, owner, aid, 2, "declined")).status_code == 422
    assert (await _call(client, owner, aid, 2, "declined", "Says he has never met the applicant")).status_code == 200
    g2 = (await _state(client, owner, aid))["guarantors"][1]
    assert g2["status"] == "declined" and "never met" in g2["last_note"] and g2["attempts"] == 2

    # They ring back and he did agree after all: the latest outcome is what counts, the history is kept.
    await _call(client, owner, aid, 2, "confirmed", "Called back, apologised, agrees")
    g2 = (await _state(client, owner, aid))["guarantors"][1]
    assert g2["status"] == "confirmed" and [c["outcome"] for c in g2["calls"]] == ["no_answer", "declined", "confirmed"]

    assert (await _call(client, owner, aid, 3, "confirmed")).status_code in (404, 422)     # only two guarantors
    assert (await client.post(f"/agent-applications/{aid}/guarantors/1/calls", headers=owner, json={"outcome": "maybe"})).status_code == 422


@pytest.mark.asyncio
async def test_an_admin_can_go_ahead_without_both_confirmed_but_only_with_a_reason_that_is_kept(client, db_session_factory):
    h, aid, owner = await _pending(client, db_session_factory)
    # A reason that says nothing is refused.
    assert (await client.post(f"/agent-applications/{aid}/approve", headers=owner, json={"override_reason": "ok"})).status_code == 422

    r = await client.post(f"/agent-applications/{aid}/approve", headers=owner, json={"override_reason": "Guarantors are the applicant's employer and were vouched for in person"})
    assert r.status_code == 200, r.text
    state = await _state(client, owner, aid)
    assert "vouched for in person" in state["override"]["reason"]            # kept on the record
    entries = await _entries(db_session_factory, "application.approve")
    assert any("guarantor_override" in (e.detail or {}) for e in entries)    # and in the audit log


@pytest.mark.asyncio
async def test_changing_a_guarantors_number_after_a_call_means_it_must_be_called_again(client, db_session_factory):
    h, aid, owner = await _pending(client, db_session_factory)
    await _call(client, owner, aid, 1, "confirmed")
    await _call(client, owner, aid, 2, "confirmed")
    assert (await _state(client, owner, aid))["all_confirmed"] is True

    # Sent back, the applicant swaps guarantor 2 for someone else.
    assert (await client.post(f"/agent-applications/{aid}/request-changes", headers=owner, json={"note": "Please use a different second guarantor"})).status_code == 200
    market_id = await _named_market(db_session_factory, "Other")
    form = await _agent_form(client, h, market_id)
    form["market_id"] = str(market_id)
    form["guarantors"][1]["phone"] = "0809 999 8888"
    form["guarantors"][1]["name"] = "A New Person"
    assert (await client.put(f"/agent-applications/{aid}/form", headers=h, json=form)).status_code == 200
    assert (await client.post(f"/agent-applications/{aid}/submit", headers=h)).status_code == 200

    guarantors = (await _state(client, owner, aid))["guarantors"]
    assert guarantors[0]["status"] == "confirmed"                            # same person, still counts
    assert guarantors[1]["status"] == "to_call"                              # a new person: the old call doesn't
    assert (await client.post(f"/agent-applications/{aid}/approve", headers=owner)).status_code == 409


@pytest.mark.asyncio
async def test_the_applicant_sees_progress_but_never_the_notes(client, db_session_factory):
    h, aid, owner = await _pending(client, db_session_factory)
    await _call(client, owner, aid, 1, "confirmed", "private note about the guarantor")
    await _call(client, owner, aid, 2, "no_answer")
    mine = (await client.get(f"/agent-applications/{aid}/guarantors", headers=h)).json()
    assert [g["status"] for g in mine["guarantors"]] == ["confirmed", "unreachable"]
    assert "note" not in str(mine).lower() and "private" not in str(mine) and "phone" not in str(mine)

    someone_else = await _sign_in(client, "+2348055500088")
    assert (await client.get(f"/agent-applications/{aid}/guarantors", headers=someone_else)).status_code == 404
    assert (await _call(client, someone_else, aid, 1, "confirmed")).status_code == 403     # only admins record calls
