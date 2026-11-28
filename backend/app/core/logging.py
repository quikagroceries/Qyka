"""Logging that works for people and for Render's log search.

On a deployed server every line is one JSON object (time, level, message and,
inside a request, its id and the signed-in user's id), so it can be searched
and filtered. Locally it is plain text. Either way the request logger records
only the method, the path (never the query string), the status and the time:
no bodies, no headers, no tokens, phone numbers, emails or ID numbers.
"""

import json
import logging
import re
import sys
import time
import uuid
from contextvars import ContextVar

from app.core.config import settings

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
# A holder (not the id itself): Starlette runs the endpoint in its own task, so a value *set* there isn't
# visible to the logging middleware afterwards, but a dict both of them share is.
user_id_var: ContextVar[dict | None] = ContextVar("user_id", default=None)

_SAFE_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")
# Fields a log call may attach with `extra=`, copied into the JSON line.
_EXTRA_FIELDS = ("method", "path", "status", "duration_ms", "job")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        line = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S") + f".{int(record.msecs):03d}Z",
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        if (rid := request_id_var.get()):
            line["request_id"] = rid
        if (holder := user_id_var.get()) and holder.get("id"):
            line["user_id"] = holder["id"]
        for field in _EXTRA_FIELDS:
            if hasattr(record, field):
                line[field] = getattr(record, field)
        if record.exc_info:
            line["exc"] = self.formatException(record.exc_info)
        return json.dumps(line, default=str)


def configure_logging() -> None:
    use_json = (settings.log_format or ("json" if settings.is_deployed else "plain")) == "json"
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        JsonFormatter() if use_json else logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s")
    )
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(logging.INFO)
    # Our own request line replaces uvicorn's access log (which also prints the query string).
    logging.getLogger("uvicorn.access").disabled = True
    logging.getLogger("sqlalchemy.engine").setLevel(logging.INFO if settings.debug else logging.WARNING)


def clean_request_id(value: str | None) -> str:
    """Reuse a caller's X-Request-ID when it is sane, otherwise make one: it ends
    up in logs and a response header, so it must not carry anything odd."""
    return value if value and _SAFE_ID.match(value) else uuid.uuid4().hex


async def request_logging_middleware(request, call_next):
    """One log line per request, and an X-Request-ID on every response so a
    user's error report can be matched to the server's log."""
    log = logging.getLogger("app.request")
    rid = clean_request_id(request.headers.get("x-request-id"))
    request_id_var.set(rid)
    user_id_var.set({})
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("unhandled error", extra={"method": request.method, "path": request.url.path, "status": 500,
                                                "duration_ms": round((time.perf_counter() - started) * 1000)})
        raise
    response.headers["X-Request-ID"] = rid
    if not request.url.path.startswith("/health"):
        log.info("request", extra={"method": request.method, "path": request.url.path, "status": response.status_code,
                                   "duration_ms": round((time.perf_counter() - started) * 1000)})
    return response
