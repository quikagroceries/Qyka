"""Every background job, and how often it runs.

A job is an async function that takes a database session, does a bounded
amount of work, and returns how many things it handled. It must be safe to run
twice in a row (idempotent) and to be interrupted; the runner (runner.py) deals
with locking, transactions and recording the result.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import service as auth_service
from app.auth import sessions as auth_sessions
from app.jobs import runner
from app.kyc import service as kyc_service
from app.activity import routes as activity_routes
from app.notifications import push as push_service
from app.orders import availability as availability_service
from app.orders import service as orders_service
from app.payments import service as payments_service
from app.stalls import service as stalls_service
from app.waitlist import digest as waitlist_digest


@dataclass(frozen=True)
class Job:
    name: str
    every: timedelta
    what: str
    fn: Callable[[AsyncSession], Awaitable[int]]


JOBS: list[Job] = [
    Job("send_push", timedelta(seconds=10), "Send new notifications to people's phones (push)", push_service.send_pending),
    Job("leave_out_unanswered_items", timedelta(seconds=30), "Leave out items the customer didn't answer about in time, and tell both sides", availability_service.expire_unanswered),
    Job("match_waiting_orders", timedelta(seconds=60), "Offer a free agent to customers waiting for one, and tell them", orders_service.match_waiting_orders),
    Job("escalate_waiting_stalls", timedelta(seconds=60), "Ask admins to confirm new stalls the hub hasn't answered in 10 minutes", stalls_service.escalate_waiting),
    Job("expire_stale_orders", timedelta(seconds=60), "Cancel orders whose payment window has closed (after checking Paystack)", payments_service.expire_stale_orders),
    Job("prune_otp_codes", timedelta(hours=1), "Delete sign-in codes that expired over a day ago", auth_service.prune_otp_codes),
    Job("prune_auth_sessions", timedelta(hours=1), "Delete sign-in sessions that ended over 30 days ago", auth_sessions.prune),
    Job("prune_kyc_uploads", timedelta(hours=1), "Remove identity photos that were started but never finished", kyc_service.prune_unconfirmed),
    Job("prune_activity", timedelta(days=1), "Remove activity, location history and chat older than 12 months", activity_routes.prune),
    Job("waitlist_digest", timedelta(hours=1), "Email owners the day's new waitlist sign-ups (once a day, from 8am)", waitlist_digest.send_daily_digest),
    Job("prune_job_runs", timedelta(days=1), "Forget job history older than two weeks", runner.prune_runs),
]

BY_NAME: dict[str, Job] = {j.name: j for j in JOBS}
