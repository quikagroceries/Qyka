"""Taking personal data out of anything that leaves the server for a third party
(error reports) or lands in a log. Phone numbers, emails, ID numbers, bank
accounts and tokens are replaced, never partially masked.

Applied to Sentry events (core/monitoring.py). The request logger never records
bodies, headers or query strings at all, so there is nothing to scrub there.
"""

import re

_PATTERNS: list[tuple[re.Pattern, str]] = [
    (re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*"), "[token]"),       # a JWT
    (re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/=-]+"), "Bearer [token]"),
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[email]"),
    # A Nigerian mobile, however it is written: +234 801 111 2222, 0801-111-2222, 08011112222...
    (re.compile(r"(?<![\w-])(?:\+?234|0)[\s-]?[789][01]\d[\s-]?\d{3}[\s-]?\d{4}(?![\w-])"), "[phone]"),
    # Any other run of 10-19 digits (a bank account, an NIN, a card): not inside a word or a UUID.
    (re.compile(r"(?<![\w-])\d{10,19}(?![\w-])"), "[number]"),
    (re.compile(r"\b[A-Za-z0-9_-]{40,}\b"), "[secret]"),                                        # refresh tokens, keys, signatures
]

# Anything stored under a key like these is dropped whole, whatever it contains.
_SENSITIVE_KEYS = ("authorization", "cookie", "token", "secret", "password", "passwd", "otp", "code", "signature", "nin", "api_key", "apikey", "refresh")
_SAFE_KEYS = {"status_code", "statuscode", "currency_code", "error_code"}


def scrub_text(text: str) -> str:
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text


def _sensitive(key: str) -> bool:
    k = key.lower()
    return k not in _SAFE_KEYS and any(part in k for part in _SENSITIVE_KEYS)


def scrub_obj(value, _depth: int = 0):
    """Recursively scrub strings and redact sensitive keys in dicts and lists."""
    if _depth > 8:
        return "[deep]"
    if isinstance(value, str):
        return scrub_text(value)
    if isinstance(value, dict):
        return {k: ("[redacted]" if isinstance(k, str) and _sensitive(k) else scrub_obj(v, _depth + 1)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [scrub_obj(v, _depth + 1) for v in value]
    return value


def scrub_event(event: dict, hint: dict | None = None) -> dict:
    """Sentry `before_send`: strip request bodies, cookies, query strings and
    auth headers outright, drop the user down to an id, and scrub the rest."""
    request = event.get("request")
    if isinstance(request, dict):
        for key in ("data", "cookies", "query_string"):
            request.pop(key, None)
        headers = request.get("headers")
        if isinstance(headers, dict):
            request["headers"] = {
                k: v for k, v in headers.items()
                if k.lower() not in ("authorization", "cookie", "x-forwarded-for", "x-real-ip", "x-qyka-reason")
            }
    user = event.get("user")
    if isinstance(user, dict):
        event["user"] = {"id": user["id"]} if user.get("id") else {}
    for key in ("message", "logentry", "exception", "breadcrumbs", "extra", "contexts", "request", "tags", "threads"):
        if key in event:
            event[key] = scrub_obj(event[key])
    return event
