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


@pytest.mark.asyncio
async def test_waitlist_keeps_name_city_and_role(client, db_session_factory):
    join = {"contact": "0803 555 0002", "name": "  Ada   Obi ", "city": "Ibadan", "role": "agent"}
    assert (await client.post("/waitlist", json=join)).status_code == 204
    # Signing up again can fill a blank but never overwrites what was given.
    again = {"contact": "+2348035550002", "name": "Someone Else", "city": "", "role": "rider", "platform": "ios"}
    assert (await client.post("/waitlist", json=again)).status_code == 204
    # Contact-only sign-ups (the short "Coming soon" slip) still work.
    assert (await client.post("/waitlist", json={"contact": "b@example.com"})).status_code == 204
    assert (await client.post("/waitlist", json={**join, "role": "boss"})).status_code == 422

    owner = await _owner(client, db_session_factory)
    entries = {e["contact"]: e for e in (await client.get("/admin/waitlist", headers=owner)).json()["entries"]}
    ada = entries["+2348035550002"]
    assert (ada["name"], ada["city"], ada["role"], ada["platform"]) == ("Ada Obi", "Ibadan", "agent", "ios")
    assert (entries["b@example.com"]["name"], entries["b@example.com"]["role"]) == (None, None)


@pytest.mark.asyncio
async def test_public_stats_count_people_and_busy_cities(client):
    people = [("0803 555 1001", "Ibadan"), ("0803 555 1002", " ibadan "), ("0803 555 1003", "IBADAN"),
              ("0803 555 1004", "Lagos"), ("0803 555 1005", None)]
    for contact, city in people:
        assert (await client.post("/waitlist", json={"contact": contact, "city": city})).status_code == 204
    assert (await client.post("/waitlist", json={"contact": "0803 555 1006", "app": "hub", "city": "Lagos"})).status_code == 204

    body = (await client.get("/waitlist/stats")).json()
    assert body["total"] == 5                                        # Qyka app only, not Hub
    assert body["cities"] == [{"city": "Ibadan", "count": 3}]        # Lagos (1) is too few to show
