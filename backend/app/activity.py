"""Writing activity log rows. Logging must never break the request it describes."""

import logging

from app.config import get_settings
from app.db import ActivityLog, session_scope

logger = logging.getLogger(__name__)

# The word classifier always returns its top guesses; below this confidence the camera ignores it too
# (frontend/features/dashboard/recognition.ts).
MIN_CONFIDENCE = 0.7


def recognition_status(predictions: list[dict]) -> tuple[str | None, float | None, str]:
    """Top label, its confidence and the log status for one inference result."""
    if not predictions:
        return None, None, "unrecognized"
    top = predictions[0]
    confidence = float(top["confidence"])
    return str(top["label"]), confidence, "ok" if confidence >= MIN_CONFIDENCE else "unrecognized"


async def log_event(
    kind: str,
    event: str,
    status: str,
    *,
    user_id: int | None = None,
    label: str | None = None,
    confidence: float | None = None,
    latency_ms: int | None = None,
) -> None:
    if not get_settings().database_url:
        return
    try:
        async with session_scope() as session:
            session.add(
                ActivityLog(
                    kind=kind,
                    event=event,
                    status=status,
                    user_id=user_id,
                    label=label,
                    confidence=confidence,
                    latency_ms=latency_ms,
                )
            )
            await session.commit()
    except Exception:
        logger.exception("Gagal mencatat log aktivitas")
