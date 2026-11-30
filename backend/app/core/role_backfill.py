"""Turns the old single `users.role` (plus `has_customer_side`) into role
grants. A plain function over a synchronous connection so the Alembic
migration calls it AND a test can run it against SQLite - Postgres-specific
behaviour (enum types) is the migration's job, not this function's.

Enum values are compared by member NAME ('AGENT'), which is how SQLAlchemy
stores them in both Postgres and SQLite.
"""

import logging
import uuid

import sqlalchemy as sa

log = logging.getLogger("alembic.runtime.migration")

STAFF = ("AGENT", "RIDER", "SHOPKEEPER")


def backfill_grants(conn: sa.Connection) -> dict:
    """Create grants from users.role / users.has_customer_side. Returns counts
    plus a list of inconsistencies found (a staff role with no profile row)."""
    # Typed ids so the same code binds UUIDs correctly on Postgres (native
    # uuid) and SQLite (the test), instead of leaning on one driver's leniency.
    uid = sa.Uuid()
    users = sa.table(
        "users",
        sa.column("id", uid), sa.column("role"), sa.column("has_customer_side"),
    )
    grants = sa.table(
        "role_grants",
        sa.column("id", uid), sa.column("user_id", uid), sa.column("role"), sa.column("status"),
    )
    agents = sa.table("agents", sa.column("user_id", uid), sa.column("on_duty"))
    riders = sa.table("riders", sa.column("user_id", uid), sa.column("status"))
    hubs = sa.table("hubs", sa.column("user_id", uid), sa.column("is_active"))

    agent_duty = {r.user_id: r.on_duty for r in conn.execute(sa.select(agents.c.user_id, agents.c.on_duty))}
    rider_status = {
        r.user_id: r.status
        for r in conn.execute(sa.select(riders.c.user_id, riders.c.status))
        if r.user_id is not None
    }
    hub_active = {r.user_id: r.is_active for r in conn.execute(sa.select(hubs.c.user_id, hubs.c.is_active))}

    made = {"ADMIN": 0, "CUSTOMER": 0, "AGENT": 0, "RIDER": 0, "SHOPKEEPER": 0}
    problems: list[str] = []
    rows: list[dict] = []
    to_customer_view: list = []

    def add(user_id, role, status="ACTIVE"):
        rows.append({"id": uuid.uuid4(), "user_id": user_id, "role": role, "status": status})
        made[role] += 1

    for u in conn.execute(sa.select(users.c.id, users.c.role, users.c.has_customer_side)):
        role = u.role
        if role == "ADMIN":
            add(u.id, "ADMIN")
            continue
        has_customer = bool(u.has_customer_side)
        if has_customer:
            add(u.id, "CUSTOMER")
        if role == "AGENT":
            if u.id not in agent_duty:
                problems.append(f"user {u.id} is an agent but has no agents row (granted anyway)")
            add(u.id, "AGENT")
            # Old model: an agent who is off duty is viewing the app as a customer.
            if has_customer and u.id in agent_duty and not agent_duty[u.id]:
                to_customer_view.append(u.id)
        elif role == "RIDER":
            if u.id not in rider_status:
                problems.append(f"user {u.id} is a rider but has no riders row (granted anyway)")
            add(u.id, "RIDER", "SUSPENDED" if rider_status.get(u.id) == "SUSPENDED" else "ACTIVE")
        elif role == "SHOPKEEPER":
            if u.id not in hub_active:
                problems.append(f"user {u.id} is a shopkeeper but has no hubs row (granted anyway)")
            add(u.id, "SHOPKEEPER", "SUSPENDED" if u.id in hub_active and not hub_active[u.id] else "ACTIVE")

    if rows:
        conn.execute(sa.insert(grants), rows)
    for uid in to_customer_view:
        conn.execute(sa.update(users).where(users.c.id == uid).values(role="CUSTOMER"))
    for p in problems:
        log.warning("role backfill: %s", p)
    return {"made": made, "off_duty_agents_moved_to_customer_view": len(to_customer_view), "problems": problems}


def restore_old_roles(conn: sa.Connection) -> None:
    """Downgrade: put users.role and users.has_customer_side back from grants."""
    users = sa.table("users", sa.column("id", sa.Uuid()), sa.column("role"), sa.column("has_customer_side"))
    grants = sa.table("role_grants", sa.column("user_id", sa.Uuid()), sa.column("role"), sa.column("status"))
    held: dict = {}
    for g in conn.execute(sa.select(grants.c.user_id, grants.c.role, grants.c.status)):
        if g.status != "REVOKED":
            held.setdefault(g.user_id, set()).add(g.role)
    for uid, roles in held.items():
        staff = next((r for r in STAFF if r in roles), None)
        role = "ADMIN" if "ADMIN" in roles else (staff or "CUSTOMER")
        conn.execute(
            sa.update(users).where(users.c.id == uid).values(role=role, has_customer_side="CUSTOMER" in roles)
        )
