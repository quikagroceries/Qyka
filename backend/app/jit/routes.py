import uuid

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.database import get_db
from app.core.etag import json_with_etag
from app.core.enums import UserRole
from app.core.security import get_current_user, require_role
from app.jit import service
from app.jit.models import SpendingAuthorization
from app.jit.schemas import (
    AccountNameOut, AttachPhotoIn, AuthorizationOut, PayVendorIn, RaiseCapIn, VendorTransferOut,
)
from app.orders.service import _load, load_order_for_participant, load_order_for_viewer

router = APIRouter()


@router.get("/orders/{order_id}/purchases", response_model=list[VendorTransferOut])
async def list_purchases(
    order_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """Purchase photos + amounts per stall - proof of goods bought. Same
    participant gate as chat: the order's customer or assigned agent only.
    Polled by the Shopping screen, so an unchanged list is an empty 304."""
    await load_order_for_participant(db, order_id, user.id)
    purchases = await service.list_purchases(db, order_id=order_id)
    return json_with_etag(request, [VendorTransferOut.model_validate(p) for p in purchases])


@router.get("/vendor-accounts/resolve", response_model=AccountNameOut)
async def resolve_vendor_account(
    account_number: str,
    bank_code: str,
    _: User = Depends(require_role(UserRole.AGENT)),
) -> AccountNameOut:
    """The name on a stall owner's account, so the agent can check it's the
    right person before paying. Looks only; nothing is saved or sent."""
    return AccountNameOut(account_name=await service.lookup_account_name(account_number.strip(), bank_code.strip()))


@router.post("/orders/{order_id}/pay-vendor", response_model=VendorTransferOut)
async def pay_vendor(
    order_id: uuid.UUID,
    body: PayVendorIn,
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> VendorTransferOut:
    """Agent pays a confirmed stall, to the account kept on it. The transfer IS the price — no free-typed
    amounts, and no free-typed accounts."""
    order = await _load(db, order_id)
    transfer = await service.pay_vendor(
        db, order=order, agent_id=agent.id, seller_id=body.seller_id,
        items=[i.model_dump() for i in body.items], photo_ref=body.photo_ref,
        photo_location=body.photo_location.model_dump() if body.photo_location else None,
    )
    return transfer


@router.post("/orders/{order_id}/purchases/{transfer_id}/photo", response_model=VendorTransferOut)
async def attach_photo(
    order_id: uuid.UUID,
    transfer_id: uuid.UUID,
    body: AttachPhotoIn,
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> VendorTransferOut:
    """Attach (or replace) a purchase photo on an already-completed transfer -
    required before finish-shopping, but never blocks the payment itself."""
    order = await _load(db, order_id)
    return await service.attach_photo(
        db, order=order, agent_id=agent.id,
        transfer_id=transfer_id, photo_ref=body.photo_ref,
        photo_location=body.photo_location.model_dump() if body.photo_location else None,
    )


@router.get("/orders/{order_id}/authorization", response_model=AuthorizationOut)
async def get_authorization(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SpendingAuthorization:
    # The order's customer, its agent, or an admin only.
    await load_order_for_viewer(db, order_id, user)
    result = await db.execute(
        select(SpendingAuthorization).where(
            SpendingAuthorization.order_id == order_id
        )
    )
    return result.scalar_one()


@router.post("/orders/{order_id}/authorization/raise", response_model=AuthorizationOut)
async def raise_cap(
    order_id: uuid.UUID,
    body: RaiseCapIn,
    db: AsyncSession = Depends(get_db),
    customer: User = Depends(get_current_user),
) -> SpendingAuthorization:
    """Customer approves an increase to the order's spending cap (overage / added item)."""
    order = await _load(db, order_id)
    if order.customer_id != customer.id:
        from fastapi import HTTPException, status
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    return await service.raise_authorization(db, order_id, body.extra)
