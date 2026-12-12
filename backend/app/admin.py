from datetime import UTC, datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.types import Date

from app.auth import require_role
from app.db import Conversation, Message, User, get_session

router = APIRouter(prefix="/api/v1/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])

WIB = timezone(timedelta(hours=7))  # Indonesia has no daylight saving time
DAYS = 7

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/stats")
async def stats(session: Session) -> dict:
    """Usage counts taken from the database: accounts, conversations and chat messages.

    Gesture submissions, the gesture library and translation logs have no data yet and are not included.
    """
    users = dict((await session.execute(select(User.role, func.count()).group_by(User.role))).all())

    today = datetime.now(WIB).date()
    first_day = today - timedelta(days=DAYS - 1)
    since = datetime(first_day.year, first_day.month, first_day.day, tzinfo=WIB).astimezone(UTC)

    local_day = cast(func.timezone("Asia/Jakarta", Message.created_at), Date)
    per_day = dict(
        (await session.execute(select(local_day, func.count()).where(Message.created_at >= since).group_by(local_day))).all()
    )
    by_source = dict(
        (
            await session.execute(
                select(Message.source, func.count()).where(Message.created_at >= since).group_by(Message.source)
            )
        ).all()
    )
    conversations_recent = await session.scalar(
        select(func.count()).select_from(Conversation).where(Conversation.created_at >= since, Conversation.status != "waiting")
    )
    conversations_active = await session.scalar(
        select(func.count()).select_from(Conversation).where(Conversation.status == "active")
    )
    messages_total = await session.scalar(select(func.count()).select_from(Message))

    daily = [
        {"date": (first_day + timedelta(days=offset)).isoformat(), "messages": per_day.get(first_day + timedelta(days=offset), 0)}
        for offset in range(DAYS)
    ]
    return {
        "users": {"sign": users.get("sign", 0), "general": users.get("general", 0), "admin": users.get("admin", 0)},
        "conversations": {"active": conversations_active or 0, "last_7_days": conversations_recent or 0},
        "messages": {
            "total": messages_total or 0,
            "last_7_days": sum(item["messages"] for item in daily),
            "by_source_7_days": {"sign": by_source.get("sign", 0), "voice": by_source.get("voice", 0)},
        },
        "daily": daily,
    }
