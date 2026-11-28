"""Banks and wallets money can be sent to (Paystack bank codes).

The list comes from Paystack, so a new bank or wallet appears without a code change: fetched when first asked for,
remembered for a day, and if Paystack can't be reached (or has no key here) the built-in list below answers instead, so a
picker never comes up empty. The built-in list is also the fallback `BY_CODE`.
"""

import time

import httpx

from app.core.config import settings

STATIC_BANKS: list[tuple[str, str]] = [
    ("044", "Access Bank"),
    ("063", "Access Bank (Diamond)"),
    ("050", "Ecobank Nigeria"),
    ("070", "Fidelity Bank"),
    ("011", "First Bank of Nigeria"),
    ("214", "First City Monument Bank"),
    ("058", "Guaranty Trust Bank"),
    ("030", "Heritage Bank"),
    ("301", "Jaiz Bank"),
    ("082", "Keystone Bank"),
    ("50211", "Kuda Bank"),
    ("999992", "OPay"),
    ("526", "Parallex Bank"),
    ("999991", "PalmPay"),
    ("076", "Polaris Bank"),
    ("101", "Providus Bank"),
    ("221", "Stanbic IBTC Bank"),
    ("068", "Standard Chartered Bank"),
    ("232", "Sterling Bank"),
    ("100", "Suntrust Bank"),
    ("032", "Union Bank of Nigeria"),
    ("033", "United Bank for Africa"),
    ("215", "Unity Bank"),
    ("035", "Wema Bank"),
    ("057", "Zenith Bank"),
    ("50515", "Moniepoint MFB"),
]

BANKS = STATIC_BANKS
BY_CODE = dict(STATIC_BANKS)

CACHE_SECONDS = 24 * 60 * 60
_MAX_PAGES = 10
# Tests swap this for httpx.MockTransport.
_transport: httpx.AsyncBaseTransport | None = None
_cache: tuple[float, list[tuple[str, str]]] | None = None


def reset_cache() -> None:
    global _cache
    _cache = None


async def _fetch_from_paystack() -> list[tuple[str, str]]:
    banks: dict[str, str] = {}
    cursor: str | None = None
    async with httpx.AsyncClient(base_url=settings.paystack_base_url, timeout=8.0, transport=_transport) as client:
        for _ in range(_MAX_PAGES):
            params = {"country": "nigeria", "currency": "NGN", "use_cursor": "true", "perPage": "100"}
            if cursor:
                params["next"] = cursor
            r = await client.get("/bank", params=params, headers={"Authorization": f"Bearer {settings.paystack_secret_key}"})
            r.raise_for_status()
            body = r.json()
            for b in body.get("data") or []:
                if b.get("active", True) and not b.get("is_deleted", False) and b.get("code") and b.get("name"):
                    banks.setdefault(str(b["code"]), str(b["name"]).strip())
            cursor = (body.get("meta") or {}).get("next")
            if not cursor:
                break
    if not banks:
        raise ValueError("Paystack returned no banks")
    return sorted(banks.items(), key=lambda kv: kv[1].lower())


async def get_banks() -> list[tuple[str, str]]:
    """Every bank we can pay: Paystack's current list, else the last good copy, else the built-in one."""
    global _cache
    if not settings.paystack_secret_key:
        return STATIC_BANKS
    now = time.monotonic()
    if _cache is not None and now - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    try:
        fresh = await _fetch_from_paystack()
    except (httpx.HTTPError, ValueError, KeyError):
        return _cache[1] if _cache is not None else STATIC_BANKS
    _cache = (now, fresh)
    return fresh


async def name_for(code: str) -> str | None:
    """The bank's name for a code, or None if it isn't a bank we can pay."""
    for c, n in await get_banks():
        if c == code:
            return n
    return BY_CODE.get(code)
