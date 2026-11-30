"""The app launch list behind the website's "Coming soon" store buttons."""

import pytest

from tests.test_admin_audit import _owner, _support


@pytest.mark.asyncio
async def test_people_join_the_launch_list_once(client, db_session_factory):
    for body in (
        {"contact": "0803 555 0001", "platform": "android"},
        {"contact": "+2348035550001"},                       # same number, written differently: no duplicate
        {"contact": "Ada@Example.com", "app": "qyka"},
        {"contact": "0803 555 0001", "app": "hub"},         # the Hub app is its own list
    ):
        assert (await client.post("/waitlist", json=body)).status_code == 204
    assert (await client.post("/waitlist", json={"contact": "not a contact"})).status_code == 422
    assert (await client.post("/waitlist", json={"contact": "a@b"})).status_code == 422

    owner = await _owner(client, db_session_factory)
    body = (await client.get("/admin/waitlist", headers=owner)).json()
    assert body["counts"] == {"qyka": 2, "hub": 1}
    assert {(e["contact"], e["app"], e["platform"]) for e in body["entries"]} == {
        ("+2348035550001", "qyka", "android"), ("ada@example.com", "qyka", None), ("+2348035550001", "hub", None),
    }
    # Contacts are personal data: support can't read the list.
    assert (await client.get("/admin/waitlist", headers=await _support(client, db_session_factory))).status_code == 403
