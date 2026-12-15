"""JIT layer: authorization caps, vendor transfers as prices, safety, overage."""

import uuid
from decimal import Decimal

import pytest
from app.core.enums import AdminLevel
from sqlalchemy import select

PHONE_CUST = "+2348010000001"
PHONE_AGENT = "+2348020000002"


from tests.conftest import set_role
from tests.conftest import stall_for
from tests.conftest import receipt_photo


async def _login(client, phone):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": code})
    return r.json()["access_token"]


async def _setup(client, db_session_factory, monkeypatch, pool="500000"):
    from app.auth.models import User
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service
    from app.markets.models import Agent, Market

    # Mock the transfer rail so no real network call happens.
    async def fake_send(*, account_number, bank_code, amount_naira, reference, reason="x"):
        return {"reference": reference, "status": "success", "fee": 0}
    monkeypatch.setattr("app.payments.transfers.send_transfer", fake_send)

    cust_token = await _login(client, PHONE_CUST)
    agent_token = await _login(client, PHONE_AGENT)
    async with db_session_factory() as s:
        agent_u = (await s.execute(select(User).where(User.phone == PHONE_AGENT))).scalar_one()
        await set_role(s, agent_u, UserRole.AGENT)
        cust = (await s.execute(select(User).where(User.phone == PHONE_CUST))).scalar_one()
        await set_role(s, cust, UserRole.ADMIN)
        cust.admin_level = AdminLevel.OWNER
        market = Market(name="M", city="PH", state="Rivers")
        s.add(market); await s.flush()
        s.add(Agent(user_id=agent_u.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal(pool),
            market_id=market.id, note="seed")
        await s.commit()
        market_id, agent_uid, cust_id = market.id, agent_u.id, cust.id
    return (
        {"Authorization": f"Bearer {cust_token}"},
        {"Authorization": f"Bearer {agent_token}"},
        market_id, agent_uid, cust_id,
    )


async def _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00", items=None):
    items = items or [{"description": "pepper"}, {"description": "rice"}]
    r = await client.post("/orders", headers=admin_h, json={
        "market_id": str(market_id), "listed_items_total": listed, "items": items})
    oid = r.json()["id"]
    deposit = Decimal(r.json()["deposit_amount"])
    if deposit > 0:
        # accept-agent is gated on the deposit being paid - fund and pay it
        # via the same dev-only wallet shortcut other suites use, so orders
        # over the threshold can still reach shopping in these tests.
        r = await client.post("/wallet/fund", headers=admin_h, json={"amount": str(deposit)})
        assert r.status_code == 200, r.text
        r = await client.post(f"/payments/orders/{oid}/deposit/pay-from-wallet", headers=admin_h)
        assert r.status_code == 200, r.text
    # Phase 1: the agent is only PROPOSED at creation - accept before shopping can start.
    r = await client.post(f"/orders/{oid}/accept-agent", headers=admin_h)
    assert r.status_code == 200, r.text
    r = await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)
    return oid, r.json()["items"]


@pytest.mark.asyncio
async def test_transfer_becomes_the_price(client, db_session_factory, monkeypatch):
    from app.orders.models import OrderItem
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id)

    # Agent pays a vendor 3000 for the pepper. The item price BECOMES 3000.
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "3000.00"}],
    })
    assert r.status_code == 200, r.text
    assert Decimal(r.json()["amount"]) == Decimal("3000.00")

    async with db_session_factory() as s:
        it = (await s.execute(select(OrderItem).where(OrderItem.id == uuid.UUID(items[0]["id"])))).scalar_one()
        assert it.confirmed_price == Decimal("3000.00"), "price should equal the transfer"


@pytest.mark.asyncio
async def test_authorization_cap_equals_goods_estimate(client, db_session_factory, monkeypatch):
    """(#9) The cap must be the GOODS estimate only - never goods + delivery
    + fee. Neither delivery nor the fee is ever paid through this
    authorization, so including them would let an agent overspend real
    goods money by roughly a delivery-quote's worth."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="7500.00")

    r = await client.get(f"/jit/orders/{oid}/authorization", headers=admin_h)
    assert r.status_code == 200, r.text
    assert Decimal(r.json()["cap"]) == Decimal("7500.00"), "cap must equal the goods estimate exactly"

    r = await client.get(f"/orders/{oid}", headers=admin_h)
    order = r.json()
    assert Decimal(order["goods_estimate"]) == Decimal("7500.00")
    # estimated_value is the COMBINED figure (goods + delivery + fee) - and
    # is deliberately larger than the cap, confirming the cap isn't keyed
    # off it.
    assert Decimal(order["estimated_value"]) == Decimal("7500.00") + Decimal("1500.00") + Decimal("562.50")

    print("Spending authorization cap correctly equals the goods estimate only.")


@pytest.mark.asyncio
async def test_authorization_cap_blocks_overspend(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    # listed 5000 -> goods-only cap = 5000 (see #9 - never the combined estimate)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    # Try to pay more than the cap in one go
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "20000.00"}],
    })
    assert r.status_code == 402, "over-cap transfer must be rejected"

    # The 402 must not swallow the customer notification: the request "fails"
    # but the notice that an approval is needed has to survive that failure.
    r = await client.get("/notifications", headers=admin_h)
    assert r.status_code == 200, r.text
    kinds = [n["kind"] for n in r.json()]
    assert "overage_approval" in kinds, (
        "hitting the cap must notify the customer, even though pay-vendor 402s"
    )


@pytest.mark.asyncio
async def test_customer_raises_cap_then_transfer_allowed(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    # listed 5000 -> goods-only cap = 5000.00
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    # spend most of the cap
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "3000.00"}]})
    assert r.status_code == 200, r.text

    # next transfer would exceed the 5000 cap (3000 + 3000 = 6000)
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[1]["id"], "price": "3000.00"}]})
    assert r.status_code == 402

    # customer approves a raise of 6000
    r = await client.post(f"/jit/orders/{oid}/authorization/raise", headers=admin_h,
                          json={"extra": "6000.00"})
    assert r.status_code == 200
    assert Decimal(r.json()["cap"]) == Decimal("11000.00")

    # now the transfer goes through
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[1]["id"], "price": "3000.00"}]})
    assert r.status_code == 200, r.text


@pytest.mark.asyncio
async def test_per_transfer_safety_cap(client, db_session_factory, monkeypatch):
    from app.core.config import settings
    settings.max_transfer_naira = 100_000
    # give a huge order cap so only the SAFETY cap can block it
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch, pool="5000000")
    # small no-deposit order, then customer raises the cap sky-high so ONLY the
    # per-transfer safety cap can block the payment.
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="20000.00")
    await client.post(f"/jit/orders/{oid}/authorization/raise", headers=admin_h,
                      json={"extra": "1000000.00"})
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "150000.00"}]})
    assert r.status_code == 400, "over the per-transfer safety cap"


@pytest.mark.asyncio
async def test_emtl_debits_pool_on_large_transfer(client, db_session_factory, monkeypatch):
    from app.float import service as float_service
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="20000.00")

    async with db_session_factory() as s:
        before = await float_service.get_pool_balance(s, market_id)

    # 15000 transfer -> pool drops by 15000 + 50 EMTL
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "15000.00"}]})
    assert r.status_code == 200, r.text

    async with db_session_factory() as s:
        after = await float_service.get_pool_balance(s, market_id)
    assert before - after == Decimal("15050.00"), "pool should drop by goods + EMTL"


@pytest.mark.asyncio
async def test_purchase_photos_exposed_to_participants_only(client, db_session_factory, monkeypatch):
    """Each vendor_transfer's photo_ref (purchase photo per stall) must be
    visible to the order's customer and assigned agent, and to no one else -
    same participant gate as chat."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "3000.00"}],
        "photo_ref": receipt_photo("stall1")})
    assert r.status_code == 200, r.text

    # Customer sees the receipt, with its photo.
    r = await client.get(f"/jit/orders/{oid}/purchases", headers=admin_h)
    assert r.status_code == 200, r.text
    purchases = r.json()
    assert len(purchases) == 1
    assert purchases[0]["amount"] == "3000.00"
    assert purchases[0]["photo_ref"] == receipt_photo("stall1")
    assert purchases[0]["status"] == "success"

    # The assigned agent sees the same thing.
    r = await client.get(f"/jit/orders/{oid}/purchases", headers=agent_h)
    assert r.status_code == 200, r.text
    assert r.json()[0]["photo_ref"] == receipt_photo("stall1")

    # A stranger cannot.
    stranger_token = await _login(client, "+2348099998888")
    stranger_h = {"Authorization": f"Bearer {stranger_token}"}
    r = await client.get(f"/jit/orders/{oid}/purchases", headers=stranger_h)
    assert r.status_code == 403, "only the order's own customer/agent may see purchase photos"

    print("Purchase photos correctly exposed to participants only.")


@pytest.mark.asyncio
async def test_items_keep_their_own_typed_price_not_an_even_split(client, db_session_factory, monkeypatch):
    """(#8) Each covered item records WHICH transfer confirmed its price
    (so the customer-facing checklist can show the right stall photo next to
    the right item) AND its own agent-typed price - never an even split of
    the transfer total. Three items, three different prices, none of them
    anywhere near amount/3."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(
        client, admin_h, agent_h, market_id, listed="5000.00",
        items=[{"description": "pepper"}, {"description": "rice"}, {"description": "beans"}],
    )

    # One transfer covers all THREE items (bought together at the same
    # stall) with three DIFFERENT agent-typed prices summing to 4000 - an
    # even split would wrongly give each item 1333.33.
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [
            {"item_id": items[0]["id"], "price": "2000.00"},
            {"item_id": items[1]["id"], "price": "1500.00"},
            {"item_id": items[2]["id"], "price": "500.00"},
        ],
        "photo_ref": receipt_photo("stall-batch")})
    assert r.status_code == 200, r.text
    assert Decimal(r.json()["amount"]) == Decimal("4000.00"), "transfer amount is the SUM of the typed prices"
    transfer_id = r.json()["id"]

    r = await client.get(f"/orders/{oid}", headers=admin_h)
    confirmed = {it["id"]: it for it in r.json()["items"]}
    assert confirmed[items[0]["id"]]["confirmed_price"] == "2000.00"
    assert confirmed[items[1]["id"]]["confirmed_price"] == "1500.00"
    assert confirmed[items[2]["id"]]["confirmed_price"] == "500.00"
    for it in confirmed.values():
        assert it["vendor_transfer_id"] == transfer_id, "all three items should link to the one shared transfer"

    r = await client.get(f"/jit/orders/{oid}/purchases", headers=admin_h)
    assert r.json()[0]["photo_ref"] == receipt_photo("stall-batch")

    print("Items keep their own typed price (no even-split fabrication) and all link to the shared transfer.")


@pytest.mark.asyncio
async def test_pay_vendor_rejects_item_not_on_order(client, db_session_factory, monkeypatch):
    """A price entry for an item that isn't actually on this order must be
    rejected outright, not silently ignored (the old item_ids-filter
    approach would have just dropped it with no error)."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": str(uuid.uuid4()), "price": "1000.00"}]})
    assert r.status_code == 400, "an item id that isn't on the order must be rejected"


# ---------- Purchase photo required (per transfer) ----------

@pytest.mark.asyncio
async def test_transfer_never_blocked_on_missing_photo(client, db_session_factory, monkeypatch):
    """The money side of the "required" policy: pay-vendor must succeed with
    NO photo at all - a slow/failed upload in a weak-signal market must
    never hold up a real transfer."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"),
        "items": [{"item_id": items[0]["id"], "price": "1500.00"}]})
    assert r.status_code == 200, r.text
    assert r.json()["photo_ref"] is None


@pytest.mark.asyncio
async def test_finish_shopping_blocked_until_photo_attached(client, db_session_factory, monkeypatch):
    """The enforcement side: finish-shopping refuses while any successful
    transfer is still missing its photo, and succeeds the moment the agent
    attaches one via the deferred attach-photo endpoint."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"),
        "items": [{"item_id": items[0]["id"], "price": "1500.00"}]})
    assert r.status_code == 200, r.text
    transfer_id = r.json()["id"]

    r = await client.post(f"/orders/{oid}/finish-shopping", headers=agent_h)
    assert r.status_code == 409, "must refuse to finish while a purchase has no photo"

    r = await client.post(
        f"/jit/orders/{oid}/purchases/{transfer_id}/photo", headers=agent_h,
        json={"photo_ref": receipt_photo("late")},
    )
    assert r.status_code == 200, r.text
    assert r.json()["photo_ref"] == receipt_photo("late")

    r = await client.post(f"/orders/{oid}/finish-shopping", headers=agent_h)
    assert r.status_code == 200, r.text

    print("Finish-shopping is correctly blocked until every purchase has a photo, never the transfer itself.")


@pytest.mark.asyncio
async def test_finish_shopping_blocked_reports_every_missing_purchase(client, db_session_factory, monkeypatch):
    """Multiple stalls, only one photographed - finishing must still be
    refused (not satisfied by partial coverage)."""
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "1500.00"}]})
    assert r.status_code == 200, r.text

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "8023456789"),
        "items": [{"item_id": items[1]["id"], "price": "1000.00"}]})
    assert r.status_code == 200, r.text

    r = await client.post(f"/orders/{oid}/finish-shopping", headers=agent_h)
    assert r.status_code == 409, "one un-photographed purchase must still block finishing"


@pytest.mark.asyncio
async def test_only_assigned_agent_can_attach_photo(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, listed="5000.00")

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"),
        "items": [{"item_id": items[0]["id"], "price": "1500.00"}]})
    transfer_id = r.json()["id"]

    stranger_token = await _login(client, "+2348010000099")
    stranger_h = {"Authorization": f"Bearer {stranger_token}"}
    r = await client.post(
        f"/jit/orders/{oid}/purchases/{transfer_id}/photo", headers=stranger_h,
        json={"photo_ref": receipt_photo("late")},
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_agent_sees_the_account_name_before_paying(client, db_session_factory, monkeypatch):
    """The stall owner's name is looked up before any money moves: shown to the
    agent first, checked again when paying, and kept on the payment."""
    import httpx
    from app.jit.models import VendorAccount

    admin_h, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)

    async def fake_resolve(*, account_number, bank_code):
        if account_number == "0000000000":
            raise httpx.HTTPStatusError("not found", request=httpx.Request("GET", "x"), response=httpx.Response(422))
        return {"account_name": "MAMA NKECHI STORES"}
    monkeypatch.setattr("app.payments.transfers.resolve_account", fake_resolve)

    r = await client.get("/jit/vendor-accounts/resolve", headers=agent_h, params={"account_number": "9012345678", "bank_code": "999992"})
    assert r.status_code == 200, r.text
    assert r.json() == {"account_name": "MAMA NKECHI STORES"}

    # Wrong length, or a number the bank doesn't know: a clear 400, nothing else.
    r = await client.get("/jit/vendor-accounts/resolve", headers=agent_h, params={"account_number": "12", "bank_code": "999992"})
    assert r.status_code == 400
    r = await client.get("/jit/vendor-accounts/resolve", headers=agent_h, params={"account_number": "0000000000", "bank_code": "999992"})
    assert r.status_code == 400 and "couldn't find" in r.json()["detail"]
    # Customers can't use it to look people up.
    r = await client.get("/jit/vendor-accounts/resolve", headers={"Authorization": f"Bearer {await _login(client, '+2348099990001')}"}, params={"account_number": "9012345678", "bank_code": "999992"})
    assert r.status_code == 403

    oid, items = await _order_shopping(client, admin_h, agent_h, market_id)
    receipt = receipt_photo()

    # Paying an account the bank can't name is refused before any money moves.
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "0000000000"), "photo_ref": receipt,
        "items": [{"item_id": items[0]["id"], "price": "1000.00"}],
    })
    assert r.status_code == 400

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt,
        "items": [{"item_id": items[0]["id"], "price": "1000.00"}],
    })
    assert r.status_code == 200, r.text
    assert r.json()["account_name"] == "MAMA NKECHI STORES"
    async with db_session_factory() as s:
        acct = (await s.execute(select(VendorAccount).where(VendorAccount.account_number == "9012345678"))).scalar_one()
        assert acct.account_name == "MAMA NKECHI STORES"


# --- Agents can only pay a confirmed stall, to the account kept on it -----------------------------


@pytest.mark.asyncio
async def test_only_a_confirmed_stall_can_be_paid_and_only_to_its_own_account(client, db_session_factory, monkeypatch):
    from app.jit.models import Seller, StallStatus, VendorTransfer
    from app.markets.models import Market

    sent_to = []

    async def fake_send(*, account_number, bank_code, amount_naira, reference, reason="x"):
        sent_to.append(account_number)
        return {"reference": reference, "status": "success", "fee": 0}

    admin_h, agent_h, market_id, _agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    monkeypatch.setattr("app.payments.transfers.send_transfer", fake_send)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id)
    pay = {"items": [{"item_id": items[0]["id"], "price": "1000.00"}]}

    async with db_session_factory() as s:
        other = Market(name="Elsewhere", city="PH", state="Rivers")
        s.add(other); await s.flush()

        def stall(name, status, market=market_id, account="8023456789", note=None):
            v = Seller(market_id=market, name=name, status=status, account_number=account,
                       bank_code="999992" if account else None, account_name="X", decision_note=note)
            s.add(v)
            return v

        pending = stall("Waiting", StallStatus.PENDING)
        rejected = stall("Fake", StallStatus.REJECTED, note="No such stall at row 3")
        elsewhere = stall("Far away", StallStatus.CONFIRMED, market=other.id)
        no_account = stall("Old stall", StallStatus.CONFIRMED, account=None)
        good = stall("Mama Chidinma", StallStatus.CONFIRMED, account="8023456789")
        await s.commit()
        ids = {k: str(v.id) for k, v in
               dict(pending=pending, rejected=rejected, elsewhere=elsewhere, no_account=no_account, good=good).items()}

    # No stall named: refused. A typed-in account is not a way round it.
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h,
                          json={**pay, "account_number": "1111111111", "bank_code": "999992"})
    assert r.status_code == 422

    for key, code, words in [
        ("pending", 409, "waiting for the hub"),
        ("rejected", 409, "No such stall at row 3"),
        ("elsewhere", 404, "isn't registered in this order's market"),
        ("no_account", 409, "no payout account"),
    ]:
        r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={**pay, "seller_id": ids[key]})
        assert r.status_code == code and words in r.text, (key, r.text)
    assert sent_to == []

    # A confirmed stall: paid to the account kept on it, whatever else is sent.
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h,
                          json={**pay, "seller_id": ids["good"], "account_number": "1111111111", "bank_code": "999992"})
    assert r.status_code == 200, r.text
    assert sent_to == ["8023456789"]
    async with db_session_factory() as s:
        t = (await s.execute(select(VendorTransfer).where(VendorTransfer.id == uuid.UUID(r.json()["id"])))).scalar_one()
        assert t.account_number == "8023456789" and str(t.seller_id) == ids["good"]


# --- Receipt photos are checked by the server (jit/photos.py) -----------------------------------


@pytest.mark.asyncio
async def test_a_receipt_photo_must_be_new_and_not_another_payments(client, db_session_factory, monkeypatch):
    from tests.conftest import stall_photo

    admin_h, agent_h, market_id, _agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id)
    stall = await stall_for(oid)

    def pay(item, photo):
        return client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
            "seller_id": stall, "photo_ref": photo, "items": [{"item_id": items[item]["id"], "price": "1000.00"}]})

    # Uploaded two hours ago, before this order: refused, and nothing was paid.
    r = await pay(0, stall_photo(age_s=7200).replace("/stalls/", "/receipts/"))
    assert r.status_code == 422 and "new photo" in r.text
    assert (await client.get(f"/jit/orders/{oid}/purchases", headers=agent_h)).json() == []

    photo = receipt_photo()
    r = await pay(0, photo)
    assert r.status_code == 200, r.text
    first = r.json()["id"]
    # The same photo for another payment: refused.
    r = await pay(1, photo)
    assert r.status_code == 422 and "already the receipt" in r.text
    # Re-attaching it to its own payment is fine.
    r = await client.post(f"/jit/orders/{oid}/purchases/{first}/photo", headers=agent_h, json={"photo_ref": photo})
    assert r.status_code == 200, r.text


@pytest.mark.asyncio
async def test_where_a_receipt_photo_was_taken_is_checked_and_flagged_never_blocking(client, db_session_factory, monkeypatch):
    from sqlalchemy import update

    from app.jit.models import VendorTransfer
    from app.markets.models import Market
    from app.notifications.models import Notification

    admin_h, agent_h, market_id, _agent_uid, admin_id = await _setup(client, db_session_factory, monkeypatch)
    async with db_session_factory() as s:
        await s.execute(update(Market).where(Market.id == market_id).values(latitude=6.455, longitude=3.384))
        await s.commit()
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id,
                                       items=[{"description": d} for d in ("a", "b", "c", "d")])
    stall = await stall_for(oid)
    near = {"latitude": 6.456, "longitude": 3.385, "accuracy_m": 15}
    far_away = {"latitude": 6.60, "longitude": 3.35, "accuracy_m": 10}  # ~16 km off, across the city

    checks = {}
    for i, (label, loc) in enumerate([("near", near), ("far", far_away), ("faked", {**near, "mocked": True}), ("none", None)]):
        r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
            "seller_id": stall, "photo_ref": receipt_photo(), "photo_location": loc,
            "items": [{"item_id": items[i]["id"], "price": "500.00"}]})
        assert r.status_code == 200, r.text  # the money always moves
        checks[label] = uuid.UUID(r.json()["id"])

    async with db_session_factory() as s:
        got = {k: (await s.execute(select(VendorTransfer.photo_check).where(VendorTransfer.id == v))).scalar_one()
               for k, v in checks.items()}
        notes = (await s.execute(select(Notification.message).where(
            Notification.user_id == admin_id, Notification.kind == "photo_alert"))).scalars().all()
    assert got == {"near": "inside", "far": "outside", "faked": "faked", "none": "no_location"}
    assert len(notes) == 3
    assert any("outside the market" in n for n in notes) and any("location-changing app" in n for n in notes)


@pytest.mark.asyncio
async def test_admins_see_each_purchase_with_its_photo_check(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, _agent_uid, _ = await _setup(client, db_session_factory, monkeypatch)
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id)
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "1000.00"}]})
    assert r.status_code == 200, r.text

    # The customer here is also the (owner) admin in these tests; a plain agent can't use the admin view.
    assert (await client.get(f"/admin/orders/{oid}/purchases", headers=agent_h)).status_code == 403
    r = await client.get(f"/admin/orders/{oid}/purchases", headers=admin_h)
    assert r.status_code == 200, r.text
    [p] = r.json()
    assert p["amount"] == "1000.00" and p["stall"] == "Stall 5678" and p["account_last4"] == "5678"
    assert p["photo_check"] == "no_location" and p["flagged"] is True
    assert "account_number" not in p
