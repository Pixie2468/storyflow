"""Symmetric encryption at rest for sensitive JSON credential blobs (Fernet)."""

from __future__ import annotations

import base64
import hashlib
import json
import logging
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from storyverse.config import settings

logger = logging.getLogger(__name__)

_ENC_FIELD = "_enc"
_warned_missing_key = False


def _build_fernet(raw_key: str) -> Fernet | None:
    key = raw_key.strip()
    if not key:
        return None
    try:
        return Fernet(key.encode("utf-8"))
    except (ValueError, TypeError):
        # Accept arbitrary secret passphrases by deriving a deterministic 32-byte Fernet key.
        digest = hashlib.sha256(key.encode("utf-8")).digest()
        return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret_dict(
    data: dict[str, Any] | None,
    *,
    key_override: str | None = None,
) -> dict[str, Any] | None:
    """Encrypt a credentials dict into ``{\"_enc\": \"<fernet-token>\"}``.

    If ``CREDENTIALS_ENCRYPTION_KEY`` is unset, logs a single warning and stores the dict
    as-is so local development keeps working without blocking setup.
    """
    global _warned_missing_key
    if not data:
        return None
    if _ENC_FIELD in data and len(data) == 1 and isinstance(data[_ENC_FIELD], str):
        return dict(data)

    raw_key = key_override if key_override is not None else settings.credentials_encryption_key
    fernet = _build_fernet(raw_key)
    if fernet is None:
        if not _warned_missing_key:
            logger.warning(
                "CREDENTIALS_ENCRYPTION_KEY is not set; social account tokens are stored unencrypted. "
                "Set a Fernet key in production."
            )
            _warned_missing_key = True
        return dict(data)

    payload = json.dumps(data, separators=(",", ":"), sort_keys=True).encode("utf-8")
    token = fernet.encrypt(payload).decode("ascii")
    return {_ENC_FIELD: token}


def decrypt_secret_dict(
    stored: dict[str, Any] | None,
    *,
    key_override: str | None = None,
) -> dict[str, Any]:
    """Decrypt a stored credentials blob, falling back transparently for legacy plaintext rows."""
    if not stored or not isinstance(stored, dict):
        return {}
    if _ENC_FIELD not in stored or not isinstance(stored.get(_ENC_FIELD), str):
        # Legacy plaintext JSON row.
        return dict(stored)

    raw_key = key_override if key_override is not None else settings.credentials_encryption_key
    fernet = _build_fernet(raw_key)
    if fernet is None:
        logger.error(
            "Encountered encrypted credentials row but CREDENTIALS_ENCRYPTION_KEY is missing."
        )
        return {}

    try:
        raw_bytes = fernet.decrypt(stored[_ENC_FIELD].encode("ascii"))
        decoded = json.loads(raw_bytes.decode("utf-8"))
        return dict(decoded) if isinstance(decoded, dict) else {}
    except (InvalidToken, ValueError, json.JSONDecodeError) as exc:
        logger.error("Failed to decrypt stored social credentials: %s", exc)
        return {}
