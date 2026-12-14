import csv
import io
from datetime import UTC, datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import Select, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.types import Date

from app.auth import require_role
from app.db import ActivityLog, Conversation, Message, User, get_session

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


# --- Activity log --------------------------------------------------------------------------------

Kind = Literal["recognition", "auth", "admin"]
Status = Literal["ok", "unrecognized", "failed"]
EXPORT_LIMIT = 10_000


class LogFilter:
    """Query parameters shared by the list, summary and export endpoints."""

    def __init__(
        self,
        kind: Annotated[Kind | None, Query()] = None,
        status: Annotated[Status | None, Query()] = None,
        days: Annotated[int, Query(ge=1, le=30)] = 7,
    ) -> None:
        self.kind, self.status, self.days = kind, status, days

    def apply(self, statement: Select) -> Select:
        statement = statement.where(ActivityLog.created_at >= datetime.now(UTC) - timedelta(days=self.days))
        if self.kind:
            statement = statement.where(ActivityLog.kind == self.kind)
        if self.status:
            statement = statement.where(ActivityLog.status == self.status)
        return statement


Filters = Annotated[LogFilter, Depends()]


def log_item(entry: ActivityLog, user_name: str | None) -> dict:
    return {
        "id": entry.id,
        "created_at": entry.created_at.isoformat(),
        "kind": entry.kind,
        "event": entry.event,
        "user": user_name,
        "label": entry.label,
        "confidence": entry.confidence,
        "latency_ms": entry.latency_ms,
        "status": entry.status,
    }


@router.get("/logs")
async def logs(
    session: Session,
    filters: Filters,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> dict:
    total = await session.scalar(filters.apply(select(func.count()).select_from(ActivityLog)))
    rows = await session.execute(
        filters.apply(select(ActivityLog, User.name).join(User, User.id == ActivityLog.user_id, isouter=True))
        .order_by(ActivityLog.id.desc())
        .limit(page_size)
        .offset((page - 1) * page_size)
    )
    return {
        "items": [log_item(entry, name) for entry, name in rows],
        "total": total or 0,
        "page": page,
        "page_size": page_size,
    }


@router.get("/logs/summary")
async def logs_summary(session: Session, filters: Filters) -> dict:
    """Counts for the same filter. Confidence and latency are averaged over recognition rows only."""
    by_status = dict(
        (await session.execute(filters.apply(select(ActivityLog.status, func.count()).group_by(ActivityLog.status)))).all()
    )
    recognition = ActivityLog.kind == "recognition"
    average_confidence, average_latency, p95_latency = (
        await session.execute(
            filters.apply(
                select(
                    func.avg(ActivityLog.confidence),
                    func.avg(ActivityLog.latency_ms),
                    func.percentile_cont(0.95).within_group(ActivityLog.latency_ms),
                ).where(recognition)
            )
        )
    ).one()
    recognition_total = await session.scalar(filters.apply(select(func.count()).select_from(ActivityLog).where(recognition)))
    unrecognized = await session.scalar(
        filters.apply(select(func.count()).select_from(ActivityLog).where(recognition, ActivityLog.status == "unrecognized"))
    )
    last_hour = await session.scalar(
        select(func.count())
        .select_from(ActivityLog)
        .where(recognition, ActivityLog.created_at >= datetime.now(UTC) - timedelta(hours=1))
    )
    recognition_total = recognition_total or 0
    return {
        "total": sum(by_status.values()),
        "by_status": {key: by_status.get(key, 0) for key in ("ok", "unrecognized", "failed")},
        "recognition": {
            "total": recognition_total,
            "per_minute_last_hour": round((last_hour or 0) / 60, 2),
            "average_confidence": round(float(average_confidence), 3) if average_confidence is not None else None,
            "unrecognized_percent": round(100 * (unrecognized or 0) / recognition_total, 1) if recognition_total else None,
            "average_latency_ms": round(float(average_latency)) if average_latency is not None else None,
            "p95_latency_ms": round(float(p95_latency)) if p95_latency is not None else None,
        },
    }


def csv_cell(value: object) -> str:
    """A cell that starts with = + - @ would be run as a formula by spreadsheet programs."""
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/logs/export.csv")
async def export_logs(session: Session, filters: Filters) -> Response:
    rows = await session.execute(
        filters.apply(select(ActivityLog, User.name).join(User, User.id == ActivityLog.user_id, isouter=True))
        .order_by(ActivityLog.id.desc())
        .limit(EXPORT_LIMIT)
    )
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["waktu", "jenis", "kejadian", "pengguna", "hasil", "keyakinan", "latensi_ms", "status"])
    for entry, name in rows:
        item = log_item(entry, name)
        writer.writerow(
            [csv_cell(item[key]) for key in ("created_at", "kind", "event", "user", "label", "confidence", "latency_ms", "status")]
        )
    return Response(
        buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="log-aktivitas.csv"'},
    )
