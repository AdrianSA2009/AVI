import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import require_role
from app.db import Conversation, ConversationMember, User, get_session
from app.realtime import manager

router = APIRouter(prefix="/api/v1/conversations", tags=["conversations"])

# No 0/O/1/I/L: the code is read aloud or typed by hand.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
WAITING_MINUTES = 15  # a code session waits this long for the partner
RANDOM_WAITING_MINUTES = 2  # a random search is dropped sooner
RANDOM_LOCK_KEY = 7001  # serialises random matching so two searchers cannot miss each other
MAX_JOIN_FAILURES = 5
JOIN_WINDOW_SECONDS = 300
_join_failures: dict[int, list[float]] = {}  # in memory only, reset on restart

Session = Annotated[AsyncSession, Depends(get_session)]
Participant = Annotated[User, Depends(require_role("sign", "general"))]
Code = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=CODE_LENGTH, max_length=CODE_LENGTH)]


class JoinInput(BaseModel):
    code: Code


class MemberOutput(BaseModel):
    id: int
    name: str
    role: Literal["sign", "general"]


class ConversationOutput(BaseModel):
    id: int
    status: Literal["waiting", "active", "ended"]
    mode: Literal["code", "random"]
    code: str | None = None  # only for a code session: the creator sees it, and only while waiting
    members: list[MemberOutput]
    created_at: datetime
    expires_at: datetime | None = None  # only while waiting


def new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


def _check_join_allowed(user_id: int) -> None:
    now = time.monotonic()
    recent = [moment for moment in _join_failures.get(user_id, []) if now - moment < JOIN_WINDOW_SECONDS]
    _join_failures[user_id] = recent
    if len(recent) >= MAX_JOIN_FAILURES:
        raise HTTPException(status_code=429, detail="Terlalu banyak percobaan. Coba lagi dalam beberapa menit.")


def _record_join_failure(user_id: int) -> None:
    _join_failures.setdefault(user_id, []).append(time.monotonic())


def _waiting_minutes(conversation: Conversation) -> int:
    return RANDOM_WAITING_MINUTES if conversation.mode == "random" else WAITING_MINUTES


def _is_expired(conversation: Conversation) -> bool:
    return (
        conversation.status == "waiting"
        and datetime.now(UTC) - conversation.created_at > timedelta(minutes=_waiting_minutes(conversation))
    )


async def _members(session: AsyncSession, conversation_id: int) -> list[MemberOutput]:
    rows = await session.execute(
        select(User.id, User.name, ConversationMember.role)
        .join(ConversationMember, ConversationMember.user_id == User.id)
        .where(ConversationMember.conversation_id == conversation_id)
        .order_by(ConversationMember.joined_at, User.id)
    )
    return [MemberOutput(id=row.id, name=row.name, role=row.role) for row in rows]


async def _output(session: AsyncSession, conversation: Conversation, viewer: User) -> ConversationOutput:
    waiting = conversation.status == "waiting"
    return ConversationOutput(
        id=conversation.id,
        status=conversation.status,
        mode=conversation.mode,
        code=conversation.code if waiting and conversation.mode == "code" and conversation.created_by == viewer.id else None,
        members=await _members(session, conversation.id),
        created_at=conversation.created_at,
        expires_at=conversation.created_at + timedelta(minutes=_waiting_minutes(conversation)) if waiting else None,
    )


async def _open_conversation(session: AsyncSession, user: User, lock: bool = False) -> Conversation | None:
    """The user's waiting or active conversation; an expired waiting one is ended on the way."""
    query = (
        select(Conversation)
        .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
        .where(ConversationMember.user_id == user.id, Conversation.status.in_(("waiting", "active")))
        .order_by(Conversation.id.desc())
    )
    if lock:
        query = query.with_for_update(of=Conversation)
    for conversation in (await session.scalars(query)).all():
        if _is_expired(conversation):
            conversation.status = "ended"
            conversation.ended_at = datetime.now(UTC)
            continue
        return conversation
    return None


@router.post("", status_code=201)
async def create_conversation(user: Participant, session: Session) -> ConversationOutput:
    if await _open_conversation(session, user, lock=True) is not None:
        await session.commit()
        raise HTTPException(status_code=409, detail="Anda masih berada di sesi yang belum berakhir")
    for _ in range(5):
        conversation = Conversation(code=new_code(), status="waiting", created_by=user.id)
        session.add(conversation)
        try:
            await session.flush()
        except IntegrityError:  # code collision: try another one
            await session.rollback()
            continue
        session.add(ConversationMember(conversation_id=conversation.id, user_id=user.id, role=user.role))
        await session.commit()
        await session.refresh(conversation)
        return await _output(session, conversation, user)
    raise HTTPException(status_code=503, detail="Gagal membuat kode sesi, coba lagi")


@router.post("/random")
async def pair_randomly(user: Participant, session: Session) -> ConversationOutput:
    """Join someone of the other role who is searching, or start searching. Pairs are always sign + general."""
    await session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": RANDOM_LOCK_KEY})
    if await _open_conversation(session, user, lock=True) is not None:
        await session.commit()
        raise HTTPException(status_code=409, detail="Anda masih berada di sesi yang belum berakhir")

    cutoff = datetime.now(UTC) - timedelta(minutes=RANDOM_WAITING_MINUTES)
    candidate = await session.scalar(
        select(Conversation)
        .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
        .where(
            Conversation.mode == "random",
            Conversation.status == "waiting",
            Conversation.created_at > cutoff,
            ConversationMember.role != user.role,
            Conversation.created_by != user.id,
        )
        .order_by(Conversation.id)
        .limit(1)
        .with_for_update(of=Conversation)
    )
    if candidate is not None:
        session.add(ConversationMember(conversation_id=candidate.id, user_id=user.id, role=user.role))
        candidate.status = "active"
        await session.commit()
        await session.refresh(candidate)
        return await _output(session, candidate, user)

    for _ in range(5):
        conversation = Conversation(code=new_code(), status="waiting", mode="random", created_by=user.id)
        session.add(conversation)
        try:
            await session.flush()
        except IntegrityError:
            await session.rollback()
            await session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": RANDOM_LOCK_KEY})
            continue
        session.add(ConversationMember(conversation_id=conversation.id, user_id=user.id, role=user.role))
        await session.commit()
        await session.refresh(conversation)
        return await _output(session, conversation, user)
    raise HTTPException(status_code=503, detail="Gagal memulai pencarian, coba lagi")


@router.post("/join")
async def join_conversation(data: JoinInput, user: Participant, session: Session) -> ConversationOutput:
    _check_join_allowed(user.id)
    if await _open_conversation(session, user, lock=True) is not None:
        await session.commit()
        raise HTTPException(status_code=409, detail="Anda masih berada di sesi yang belum berakhir")

    conversation = await session.scalar(
        select(Conversation)
        .where(Conversation.code == data.code, Conversation.status == "waiting", Conversation.mode == "code")
        .with_for_update()
    )
    if conversation is None or _is_expired(conversation):
        if conversation is not None:
            conversation.status = "ended"
            conversation.ended_at = datetime.now(UTC)
        await session.commit()
        _record_join_failure(user.id)
        raise HTTPException(status_code=404, detail="Kode tidak valid atau sudah kedaluwarsa")

    members = await _members(session, conversation.id)
    if any(member.role == user.role for member in members):
        await session.rollback()
        raise HTTPException(status_code=409, detail="Sesi ini membutuhkan pengguna dengan peran yang berbeda")

    session.add(ConversationMember(conversation_id=conversation.id, user_id=user.id, role=user.role))
    conversation.status = "active"
    await session.commit()
    await session.refresh(conversation)
    return await _output(session, conversation, user)


@router.get("/current")
async def current_conversation(user: Participant, session: Session) -> ConversationOutput:
    conversation = await _open_conversation(session, user)
    await session.commit()  # persists an expired conversation ended by the lookup
    if conversation is None:
        raise HTTPException(status_code=404, detail="Tidak ada sesi yang sedang berjalan")
    return await _output(session, conversation, user)


@router.post("/{conversation_id}/leave")
async def leave_conversation(conversation_id: int, user: Participant, session: Session) -> ConversationOutput:
    conversation = await session.scalar(
        select(Conversation)
        .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
        .where(Conversation.id == conversation_id, ConversationMember.user_id == user.id)
        .with_for_update(of=Conversation)
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    if conversation.status != "ended":
        conversation.status = "ended"
        conversation.ended_at = datetime.now(UTC)
        await session.commit()
        await session.refresh(conversation)
        await manager.end(conversation.id)
    return await _output(session, conversation, user)
