import enum


class UserRole(str, enum.Enum):
    CUSTOMER = "customer"
    AGENT = "agent"
    RIDER = "rider"
    # Runs the hub in a market: agents drop bought goods here, and the
    # shopkeeper hands them on to a rider (see app/hubs).
    SHOPKEEPER = "shopkeeper"
    ADMIN = "admin"


class AdminLevel(str, enum.Enum):
    """What an admin may do. SUPER is above everyone: the only level that adds,
    promotes, demotes or removes admins (and resets their 2FA); the account in
    BOOTSTRAP_ADMIN_EMAIL is always one. OWNER can do everything else, money
    rules and the audit log included. SUPPORT runs day-to-day operations
    (orders, people, hubs) but can't touch money settings."""

    SUPER = "super"
    OWNER = "owner"
    SUPPORT = "support"


class UserStatus(str, enum.Enum):
    ACTIVE = "active"
    FLAGGED = "flagged"
    LOCKED = "locked"
    # An admin-initiated soft delete: sign-in and every API call are refused
    # (see core/security.py::get_current_user), but the row and every order/
    # wallet/payment record it's linked to stay intact. Reversible any time
    # via admin/service.py::reactivate_user.
    SUSPENDED = "suspended"


class GrantStatus(str, enum.Enum):
    """Where one role stands for one person (see core/roles.py). A grant is
    the ONLY thing that says someone may act in a role; UserRole on the
    account (active_role) just says which app opens."""

    ACTIVE = "active"
    # Paused by an admin: the role is still theirs, but every action in it is
    # refused until reactivated. It still counts as holding the role, so a
    # suspended agent can't pick up a second staff role to get round it.
    SUSPENDED = "suspended"
    # Taken away for good (an admin ended the role). Kept as history; a fresh
    # grant later reactivates the same row.
    REVOKED = "revoked"


class ApplicationStatus(str, enum.Enum):
    # Being filled in: saved on the server so the form survives closing the app.
    DRAFT = "draft"
    PENDING = "pending"
    # An admin sent it back with a note; the applicant edits and resubmits.
    CHANGES_REQUESTED = "changes_requested"
    APPROVED = "approved"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


# Applications that are still live: one per person per kind at a time.
OPEN_APPLICATION_STATUSES = (
    ApplicationStatus.DRAFT,
    ApplicationStatus.PENDING,
    ApplicationStatus.CHANGES_REQUESTED,
)


class KycPurpose(str, enum.Enum):
    """What a private KYC upload is for (see app/kyc)."""

    ID_DOCUMENT = "id_document"
    SELFIE = "selfie"
    ADDRESS_PROOF = "address_proof"
    GUARANTOR_ADDRESS_PROOF = "guarantor_address_proof"
    DRIVERS_LICENCE = "drivers_licence"
    VEHICLE_PAPERS = "vehicle_papers"
    VEHICLE_PHOTO = "vehicle_photo"
    STALL_PHOTO = "stall_photo"   # a hub applicant's stall, front and inside


class ApplicationKind(str, enum.Enum):
    AGENT = "agent"
    RIDER = "rider"
    SHOPKEEPER = "shopkeeper"


class RiderStatus(str, enum.Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class OrderStatus(str, enum.Enum):
    # Happy path
    DRAFT = "draft"
    # An agent has been proposed but not yet accepted by the customer - the
    # agent does NOT have access to this order yet (agent_id is still unset;
    # see Order.proposed_agent_id). Sits between DRAFT and AGENT_ASSIGNED.
    PROPOSED = "proposed"
    AGENT_ASSIGNED = "agent_assigned"
    SHOPPING = "shopping"
    AWAITING_PAYMENT = "awaiting_payment"
    PAID = "paid"
    # Custody at the market hub (see app/hubs): the agent drops the goods,
    # the shopkeeper confirms what actually arrived, then marks them ready
    # for a rider.
    DROPPED_AT_HUB = "dropped_at_hub"
    RECEIVED_BY_HUB = "received_by_hub"
    READY_FOR_PICKUP = "ready_for_pickup"
    # Legacy: the agent used to pack and hand to a courier. Nothing moves INTO
    # this any more; it stays only so orders already packed can finish.
    PACKED = "packed"
    OUT_FOR_DELIVERY = "out_for_delivery"
    DELIVERED = "delivered"
    CLOSED = "closed"
    # Exits
    CANCELLED = "cancelled"
    CANCELLED_UNPAID = "cancelled_unpaid"
    DISPUTED = "disputed"


class LedgerDirection(str, enum.Enum):
    DEBIT = "debit"    # money leaving the float pool (agent buying)
    CREDIT = "credit"  # money returning to the pool (customer paying)


class TransactionStatus(str, enum.Enum):
    PENDING = "pending"
    SUCCESS = "success"
    FAILED = "failed"


class MarketStatus(str, enum.Enum):
    """Whether a market takes orders. Only PILOT and LIVE do - COMING_SOON is
    for markets listed on the site but not set up yet (orders.service.create_order)."""

    COMING_SOON = "coming_soon"
    PILOT = "pilot"
    LIVE = "live"


class VenueType(str, enum.Enum):
    """Where Qyka shops — drives customer flow branching."""

    LOCAL_MARKET = "local_market"  # open-air; bargain; optional stalls
    SUPERMARKET = "supermarket"  # fixed catalogue / fixed price path
