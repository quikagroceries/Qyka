"""Encryption for sensitive application data at rest.

An application form holds a NIN, a home address, two guarantors and bank
details. It's stored as one Fernet token (AES-128-CBC + HMAC), so a database
dump or a stray SELECT shows nothing readable. The key lives only in the
environment (KYC_ENCRYPTION_KEY), never in the database.

Keys rotate by listing the new one first: new data is encrypted with it, old
data still decrypts with the others until it's rewritten.
"""

import base64
import json
import logging
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from fastapi import HTTPException, status

from app.core.config import settings

logger = logging.getLogger(__name__)

# Publicly known: only ever used when no key is configured outside production
# (config.py refuses to start in production without a real one).
_DEV_KEY = base64.urlsafe_b64encode(b"qyka-dev-kyc-key-not-for-prod!!!"[:32]).decode()


@lru_cache(maxsize=8)
def _cipher(configured: str) -> MultiFernet:
    keys = [k.strip() for k in configured.split(",") if k.strip()]
    if not keys:
        logger.warning("KYC_ENCRYPTION_KEY is not set: using the publicly-known development key")
        keys = [_DEV_KEY]
    return MultiFernet([Fernet(k.encode()) for k in keys])


def encrypt_json(obj: dict) -> str:
    return _cipher(settings.kyc_encryption_key).encrypt(
        json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()
    ).decode()


def decrypt_json(token: str) -> dict:
    try:
        return json.loads(_cipher(settings.kyc_encryption_key).decrypt(token.encode()))
    except InvalidToken:
        # Wrong or rotated-away key. Say nothing about the data; this is ours to fix.
        logger.error("could not decrypt an application form: no configured key matches")
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Something went wrong on our side. Please try again.",
        )
