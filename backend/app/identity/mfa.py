"""Two-step sign-in: time-based codes (RFC 6238) from an authenticator app, plus recovery codes.

Secrets are encrypted at rest with a key derived from SECRET_KEY, recovery codes are stored as
keyed hashes, and an accepted time step is remembered so a code cannot be replayed.
"""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import constant_time_equals, keyed_hash
from app.identity.models import MfaCredential, MfaRecoveryCode, User
from app.identity.service import now

STEP_SECONDS = 30
DIGITS = 6
WINDOW = 1  # accept one step either side: phone clocks drift
RECOVERY_CODES = 10
ISSUER = "MediCare AI"


def _fernet(settings: Settings) -> Fernet:
    key = hashlib.sha256(f"mfa-secret:{settings.secret_key}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def code_at(secret_b32: str, step: int) -> str:
    key = base64.b32decode(secret_b32)
    # RFC 6238 authenticator apps use HMAC-SHA1; it is not used here as a collision-resistant hash.
    digest = hmac.new(key, struct.pack(">Q", step), "sha1").digest()
    offset = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return f"{number % 10**DIGITS:0{DIGITS}d}"


def matching_step(secret_b32: str, code: str, at: float | None = None) -> int | None:
    current = int((time.time() if at is None else at) // STEP_SECONDS)
    for step in range(current - WINDOW, current + WINDOW + 1):
        if constant_time_equals(code_at(secret_b32, step), code):
            return step
    return None


def credential(db: Session, user_id, *, lock: bool = False) -> MfaCredential | None:
    query = select(MfaCredential).where(MfaCredential.user_id == user_id)
    return db.scalar(query.with_for_update() if lock else query)


def is_enabled(db: Session, user_id) -> bool:
    row = credential(db, user_id)
    return row is not None and row.enabled_at is not None


def begin_setup(db: Session, settings: Settings, user: User) -> tuple[str, str]:
    """Store a new, not yet active secret. Returns (secret, otpauth URI) to show once."""
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    row = credential(db, user.id)
    if row is None:
        row = MfaCredential(user_id=user.id, secret_encrypted="")
        db.add(row)
    row.secret_encrypted = _fernet(settings).encrypt(secret.encode()).decode()
    row.enabled_at = row.last_used_step = None
    label = quote(f"{ISSUER}:{user.email}")
    return secret, f"otpauth://totp/{label}?secret={secret}&issuer={quote(ISSUER)}"


def check_code(db: Session, settings: Settings, row: MfaCredential, code: str) -> bool:
    """Accept a current authenticator code once."""
    try:
        secret = _fernet(settings).decrypt(row.secret_encrypted.encode()).decode()
    except InvalidToken:  # SECRET_KEY was rotated: only a recovery code can help now
        return False
    step = matching_step(secret, code.strip())
    if step is None or (row.last_used_step is not None and step <= row.last_used_step):
        return False
    row.last_used_step = step
    return True


def _recovery_hash(settings: Settings, user_id, code: str) -> str:
    normal = code.strip().lower().replace("-", "").replace(" ", "")
    return keyed_hash(settings.secret_key, "mfa-recovery", str(user_id), normal)


def new_recovery_codes(db: Session, settings: Settings, user_id) -> list[str]:
    """Replace every existing code. The plain codes are returned once and never stored."""
    db.execute(delete(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user_id))
    codes = [f"{secrets.token_hex(4)}-{secrets.token_hex(4)}" for _ in range(RECOVERY_CODES)]
    db.add_all(
        MfaRecoveryCode(user_id=user_id, code_hash=_recovery_hash(settings, user_id, c))
        for c in codes
    )
    return codes


def use_recovery_code(db: Session, settings: Settings, user_id, code: str) -> bool:
    row = db.scalar(
        select(MfaRecoveryCode)
        .where(
            MfaRecoveryCode.user_id == user_id,
            MfaRecoveryCode.used_at.is_(None),
            MfaRecoveryCode.code_hash == _recovery_hash(settings, user_id, code),
        )
        .with_for_update()
    )
    if row is None:
        return False
    row.used_at = now()
    return True


def recovery_codes_left(db: Session, user_id) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(MfaRecoveryCode)
            .where(MfaRecoveryCode.user_id == user_id, MfaRecoveryCode.used_at.is_(None))
        )
        or 0
    )


def verify_second_step(db: Session, settings: Settings, user_id, code: str) -> str | None:
    """Returns how the step was passed ("code" or "recovery"), or None. The caller commits."""
    row = credential(db, user_id, lock=True)  # two requests must not both accept one code
    if row is None or row.enabled_at is None:
        return None
    if check_code(db, settings, row, code):
        return "code"
    return "recovery" if use_recovery_code(db, settings, user_id, code) else None


def disable(db: Session, user_id) -> None:
    db.execute(delete(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user_id))
    db.execute(delete(MfaCredential).where(MfaCredential.user_id == user_id))
