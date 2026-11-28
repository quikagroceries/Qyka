import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin import audit
from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.enums import UserRole
from app.core.security import require_role
from app.market_changes import service
from app.market_changes.schemas import DecisionIn, RequestMarketChangeIn

# The agent's side: /agent/market-change
router = APIRouter()
# The admin's side: /admin/market-changes (audited)
admin_router = APIRouter(route_class=AuditedRoute)


@router.get("")
async def my_status(db: AsyncSession = Depends(get_db), agent: User = Depends(require_role(UserRole.AGENT))) -> dict:
    """Where I am, any open request, the last decision, and whether I can ask now (and if not, why)."""
    return await service.status_for(db, agent)


@router.post("", status_code=201)
async def request_change(
    body: RequestMarketChangeIn, db: AsyncSession = Depends(get_db), agent: User = Depends(require_role(UserRole.AGENT)),
) -> dict:
    await service.create(db, agent, market_id=body.market_id, reason=body.reason)
    return await service.status_for(db, agent)


@router.post("/{request_id}/cancel")
async def cancel_request(
    request_id: uuid.UUID, db: AsyncSession = Depends(get_db), agent: User = Depends(require_role(UserRole.AGENT)),
) -> dict:
    await service.cancel(db, agent, request_id)
    return await service.status_for(db, agent)


@admin_router.get("")
async def list_requests(
    status: str | None = None, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin()),
) -> list[dict]:
    return await service.list_for_admin(db, status_filter=status)


@admin_router.post("/{request_id}/approve")
async def approve_request(
    request_id: uuid.UUID, body: DecisionIn, request: Request, db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("agent.market_change.approve")),
) -> dict:
    req = await service.approve(db, admin, request_id, body.note)
    audit.note(request, request_id=str(req.id), agent=str(req.user_id), to_market=str(req.to_market_id), note=body.note)
    return {"id": str(req.id), "status": req.status}


@admin_router.post("/{request_id}/decline")
async def decline_request(
    request_id: uuid.UUID, body: DecisionIn, request: Request, db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("agent.market_change.decline")),
) -> dict:
    req = await service.decline(db, admin, request_id, body.note)
    audit.note(request, request_id=str(req.id), agent=str(req.user_id), note=body.note)
    return {"id": str(req.id), "status": req.status}
