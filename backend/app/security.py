import time
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException

from app.config import get_settings

hasher = PasswordHasher()
# Verified when the email is unknown, so both failures take about the same time.
DUMMY_HASH = hasher.hash("kata-sandi-tiruan")

MAX_FAILURES = 5
FAILURE_WINDOW_SECONDS = 300
_failures: dict[str, list[float]] = {}


def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def _secret() -> str:
    secret = get_settings().jwt_secret_key
    if len(secret) < 32:
        raise HTTPException(status_code=503, detail="JWT_SECRET_KEY belum dikonfigurasi (minimal 32 karakter)")
    return secret


def create_access_token(user_id: int) -> str:
    settings = get_settings()
    expires = datetime.now(UTC) + timedelta(minutes=settings.access_token_expire_minutes)
    return jwt.encode({"sub": str(user_id), "exp": expires}, _secret(), algorithm=settings.jwt_algorithm)


def read_access_token(token: str) -> int | None:
    try:
        payload = jwt.decode(
            token, _secret(), algorithms=[get_settings().jwt_algorithm], options={"require": ["sub", "exp"]}
        )
        return int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None


# In-memory only: counts reset on restart and are not shared between worker processes.
def check_login_allowed(key: str) -> None:
    now = time.monotonic()
    recent = [moment for moment in _failures.get(key, []) if now - moment < FAILURE_WINDOW_SECONDS]
    _failures[key] = recent
    if len(recent) >= MAX_FAILURES:
        raise HTTPException(status_code=429, detail="Terlalu banyak percobaan. Coba lagi dalam beberapa menit.")


def record_login_failure(key: str) -> None:
    _failures.setdefault(key, []).append(time.monotonic())


def clear_login_failures(key: str) -> None:
    _failures.pop(key, None)
