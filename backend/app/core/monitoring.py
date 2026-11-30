"""Error tracking. Off unless SENTRY_DSN is set, and when it is, personal data is
scrubbed from every event before it leaves (core/scrub.py)."""

import logging
import os

from app.core.config import settings
from app.core.scrub import scrub_event

logger = logging.getLogger(__name__)
_started = False


def init_sentry(service: str = "api") -> bool:
    """Start Sentry for this process. `service` ("api" or "worker") tags every event."""
    global _started
    if _started or not settings.sentry_dsn:
        return False
    try:
        import sentry_sdk
    except ImportError:  # the package is optional: no DSN, no Sentry, no problem
        logger.warning("SENTRY_DSN is set but sentry-sdk is not installed")
        return False
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.environment,
        release=os.environ.get("RENDER_GIT_COMMIT"),
        send_default_pii=False,
        traces_sample_rate=settings.sentry_traces_sample_rate,
        before_send=scrub_event,
        max_request_body_size="never",
    )
    sentry_sdk.set_tag("service", service)
    _started = True
    return True


def capture_job_failure(job: str, exc: BaseException) -> None:
    """Report a failed background job (tagged with its name). A no-op without Sentry."""
    if not _started:
        return
    import sentry_sdk

    with sentry_sdk.new_scope() as scope:
        scope.set_tag("job", job)
        sentry_sdk.capture_exception(exc)
