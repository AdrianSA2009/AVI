import asyncio
import json
import logging
import time
from collections import deque
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import gesture_files, security
from app.auth import COOKIE_NAME, require_role
from app.config import get_settings
from app.db import ActivityLog, Conversation, ConversationMember, GestureSubmission, Message, User, get_session, session_scope
from app.realtime import manager

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/conversations", tags=["messages"])

MAX_TEXT_LENGTH = 500
MAX_FRAME_BYTES = 2000
HISTORY_LIMIT = 50
RATE_LIMIT_MESSAGES = 20
RATE_LIMIT_SECONDS = 10
PURGE_INTERVAL_SECONDS = 6 * 3600

Session = Annotated[AsyncSession, Depends(get_session)]
Participant = Annotated[User, Depends(require_role("sign", "general"))]


def serialize(message: Message, client_id: str | None = None) -> dict:
    data = {
        "id": message.id,
        "sender_id": message.sender_id,
        "source": message.source,
        "text": message.text,
        "created_at": message.created_at.isoformat(),
    }
    if client_id is not None:
        data["client_id"] = client_id
    return data


async def _recent_messages(session: AsyncSession, conversation_id: int, limit: int, before: int | None = None) -> list[Message]:
    query = select(Message).where(Message.conversation_id == conversation_id)
    if before is not None:
        query = query.where(Message.id < before)
    rows = (await session.scalars(query.order_by(Message.id.desc()).limit(limit))).all()
    return list(reversed(rows))


@router.get("/{conversation_id}/messages")
async def list_messages(
    conversation_id: int,
    user: Participant,
    session: Session,
    limit: Annotated[int, Query(ge=1, le=100)] = HISTORY_LIMIT,
    before: Annotated[int | None, Query(ge=1)] = None,
) -> dict[str, list[dict]]:
    member = await session.scalar(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id, ConversationMember.user_id == user.id
        )
    )
    if member is None:
        raise HTTPException(status_code=404, detail="Sesi tidak ditemukan")
    return {"messages": [serialize(item) for item in await _recent_messages(session, conversation_id, limit, before)]}


async def _authorize(websocket: WebSocket, conversation_id: int) -> User | None:
    """The user behind the cookie, if they are a member of an active conversation."""
    origin = websocket.headers.get("origin")
    if origin is not None and origin not in get_settings().cors_origins:
        return None  # cookies are sent cross-site, so the page that opened this socket must be ours
    token = websocket.cookies.get(COOKIE_NAME)
    user_id = security.read_access_token(token) if token else None
    if user_id is None:
        return None
    async with session_scope() as session:
        user = await session.get(User, user_id)
        if user is None or user.role not in ("sign", "general"):
            return None
        conversation = await session.scalar(
            select(Conversation)
            .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
            .where(
                Conversation.id == conversation_id,
                Conversation.status == "active",
                ConversationMember.user_id == user.id,
            )
        )
        return user if conversation is not None else None


async def _error(websocket: WebSocket, code: str, detail: str) -> None:
    await websocket.send_json({"type": "error", "code": code, "detail": detail})


@router.websocket("/{conversation_id}/ws")
async def conversation_socket(websocket: WebSocket, conversation_id: int) -> None:
    user = await _authorize(websocket, conversation_id)
    if user is None:
        await websocket.close(code=1008)  # before accept: the handshake is refused with HTTP 403
        return
    await websocket.accept()
    manager.add(conversation_id, websocket, user.id)

    async with session_scope() as session:
        history = [serialize(item) for item in await _recent_messages(session, conversation_id, HISTORY_LIMIT)]
    await websocket.send_json(
        {"type": "history", "messages": history, "online": manager.online_users(conversation_id)}
    )
    await manager.broadcast(conversation_id, {"type": "presence", "user_id": user.id, "online": True}, skip=websocket)

    sent: deque[float] = deque()
    try:
        while True:
            raw = await websocket.receive_text()
            if len(raw.encode()) > MAX_FRAME_BYTES:
                await _error(websocket, "too_long", "Pesan terlalu panjang.")
                continue
            try:
                data = json.loads(raw)
            except ValueError:
                data = None
            if not isinstance(data, dict):
                await _error(websocket, "invalid", "Format pesan tidak valid.")
                continue
            if data.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            text = data.get("text")
            if data.get("type") != "message" or not isinstance(text, str) or not text.strip():
                await _error(websocket, "invalid", "Pesan kosong atau tidak valid.")
                continue
            text = text.strip()
            if len(text) > MAX_TEXT_LENGTH:
                await _error(websocket, "too_long", f"Pesan maksimal {MAX_TEXT_LENGTH} karakter.")
                continue
            now = time.monotonic()
            while sent and now - sent[0] > RATE_LIMIT_SECONDS:
                sent.popleft()
            if len(sent) >= RATE_LIMIT_MESSAGES:
                await _error(websocket, "rate_limited", "Terlalu banyak pesan. Tunggu sebentar.")
                continue
            sent.append(now)

            client_id = data.get("client_id")
            async with session_scope() as session:
                conversation = await session.get(Conversation, conversation_id)
                if conversation is None or conversation.status != "active":
                    await manager.end(conversation_id)
                    return
                message = Message(
                    conversation_id=conversation_id,
                    sender_id=user.id,
                    source="sign" if user.role == "sign" else "voice",  # from the role, never from the client
                    text=text,
                )
                session.add(message)
                await session.commit()
                await session.refresh(message)
            await manager.broadcast(
                conversation_id,
                {"type": "message", "message": serialize(message, client_id if isinstance(client_id, str) else None)},
            )
    except WebSocketDisconnect:
        pass
    finally:
        manager.remove(conversation_id, websocket)
        if not manager.is_online(conversation_id, user.id):
            await manager.broadcast(conversation_id, {"type": "presence", "user_id": user.id, "online": False})


async def purge_old_history(now: datetime | None = None) -> dict[str, int]:
    """Delete messages, activity logs and rejected gesture submissions past the retention period, then old finished or never-joined conversations."""
    cutoff = (now or datetime.now(UTC)) - timedelta(days=get_settings().history_retention_days)
    async with session_scope() as session:
        messages = await session.execute(delete(Message).where(Message.created_at < cutoff))
        logs = await session.execute(delete(ActivityLog).where(ActivityLog.created_at < cutoff))
        stale = select(Conversation.id).where(
            Conversation.status.in_(("waiting", "ended")),
            func.coalesce(Conversation.ended_at, Conversation.created_at) < cutoff,
        )
        has_messages = select(Message.conversation_id)
        stale = stale.where(Conversation.id.not_in(has_messages))
        await session.execute(delete(ConversationMember).where(ConversationMember.conversation_id.in_(stale)))
        conversations = await session.execute(delete(Conversation).where(Conversation.id.in_(stale)))
        rejected = list(
            await session.execute(
                select(GestureSubmission.id, GestureSubmission.file_name).where(
                    GestureSubmission.status == "rejected", GestureSubmission.reviewed_at < cutoff
                )
            )
        )
        if rejected:
            await session.execute(delete(GestureSubmission).where(GestureSubmission.id.in_([row.id for row in rejected])))
        await session.commit()
    for row in rejected:  # files go after the commit: a leftover file is harmless, a missing one is not
        gesture_files.delete("submissions", row.file_name)
    return {
        "messages": messages.rowcount or 0,
        "conversations": conversations.rowcount or 0,
        "logs": logs.rowcount or 0,
        "submissions": len(rejected),
    }


async def retention_loop() -> None:
    while True:
        try:
            result = await purge_old_history()
            if any(result.values()):
                logger.info("Riwayat lama dihapus: %s", result)
        except Exception:
            logger.exception("Gagal menghapus riwayat lama")
        await asyncio.sleep(PURGE_INTERVAL_SECONDS)
