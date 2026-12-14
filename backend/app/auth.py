from collections.abc import Callable, Coroutine
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import security
from app.activity import log_event
from app.config import get_settings
from app.db import User, get_session

COOKIE_NAME = "sibi_session"

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Session = Annotated[AsyncSession, Depends(get_session)]


class RegisterInput(BaseModel):
    name: Name
    email: Email
    password: Password
    role: Literal["sign", "general"]  # admin accounts come from app.create_admin only


class LoginInput(BaseModel):
    email: Email
    password: Password


class UserOutput(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: Literal["sign", "general", "admin"]


class SessionOutput(BaseModel):
    user: UserOutput
    expires_in: int = Field(description="Masa berlaku sesi dalam detik")


def start_session(response: Response, user: User) -> SessionOutput:
    settings = get_settings()
    max_age = settings.access_token_expire_minutes * 60
    response.set_cookie(
        COOKIE_NAME,
        security.create_access_token(user.id),
        max_age=max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return SessionOutput(user=UserOutput.model_validate(user), expires_in=max_age)


async def current_user(session: Session, token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None) -> User:
    user_id = security.read_access_token(token) if token else None
    user = await session.get(User, user_id) if user_id is not None else None
    if user is None:
        raise HTTPException(status_code=401, detail="Silakan masuk terlebih dahulu")
    return user


def require_role(*roles: str) -> Callable[..., Coroutine[Any, Any, User]]:
    """Dependency for endpoints limited to some roles, e.g. Depends(require_role("admin"))."""

    async def check(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Anda tidak memiliki akses")
        return user

    return check


@router.post("/register", status_code=201)
async def register(data: RegisterInput, response: Response, session: Session) -> SessionOutput:
    user = User(
        name=data.name, email=data.email, password_hash=security.hash_password(data.password), role=data.role
    )
    session.add(user)
    try:
        await session.commit()
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Email sudah terdaftar") from exc
    await log_event("auth", "register", "ok", user_id=user.id)
    return start_session(response, user)


@router.post("/login")
async def login(data: LoginInput, request: Request, response: Response, session: Session) -> SessionOutput:
    key = f"{request.client.host if request.client else '-'}:{data.email}"
    security.check_login_allowed(key)
    user = await session.scalar(select(User).where(User.email == data.email))
    password_ok = security.verify_password(data.password, user.password_hash if user else security.DUMMY_HASH)
    if user is None or not password_ok:
        security.record_login_failure(key)
        # Only an existing account is linked; a mistyped email is not stored.
        await log_event("auth", "login_failed", "failed", user_id=user.id if user else None)
        raise HTTPException(status_code=401, detail="Email atau kata sandi salah")
    security.clear_login_failures(key)
    await log_event("auth", "login_ok", "ok", user_id=user.id)
    return start_session(response, user)


@router.post("/logout", status_code=204)
async def logout(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, httponly=True, secure=get_settings().cookie_secure, samesite="lax")


@router.get("/me")
async def me(user: Annotated[User, Depends(current_user)]) -> UserOutput:
    return UserOutput.model_validate(user)
