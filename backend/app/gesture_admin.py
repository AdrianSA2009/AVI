"""Admin side of the gesture library: review submissions, manage gestures and their samples."""

import asyncio
import os
import re
import tempfile
import zipfile
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import gesture_files
from app.activity import log_event
from app.auth import require_role
from app.db import Gesture, GestureSample, GestureSubmission, User, get_session
from app.gestures import Category, read_upload, submission_item

router = APIRouter(prefix="/api/v1/admin", tags=["admin-gestures"])
Session = Annotated[AsyncSession, Depends(get_session)]
Admin = Annotated[User, Depends(require_role("admin"))]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
EXPORT_LIMIT = 2000


class ApproveInput(BaseModel):
    """Optional corrections: the admin may fix the meaning or the category before it enters the library."""

    label: Label | None = None
    category: Category | None = None


class RejectInput(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class GestureInput(BaseModel):
    label: Label
    category: Category


class GesturePatch(BaseModel):
    label: Label | None = None
    category: Category | None = None


def gesture_item(gesture: Gesture, sample_count: int) -> dict:
    return {"id": gesture.id, "label": gesture.label, "category": gesture.category, "sample_count": sample_count}


def sample_item(sample: GestureSample) -> dict:
    return {
        "id": sample.id,
        "gesture_id": sample.gesture_id,
        "created_at": sample.created_at.isoformat(),
        "from_submission": sample.submission_id is not None,
        "image_url": f"/gestures/media/samples/{sample.id}",
    }


# --- Submissions -------------------------------------------------------------------------------


@router.get("/submissions")
async def submissions(
    session: Session,
    _: Admin,
    status: Annotated[Literal["pending", "approved", "rejected", "all"], Query()] = "pending",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> dict:
    query = select(GestureSubmission, User.name).join(User, User.id == GestureSubmission.user_id, isouter=True)
    total_query = select(func.count()).select_from(GestureSubmission)
    if status != "all":
        query = query.where(GestureSubmission.status == status)
        total_query = total_query.where(GestureSubmission.status == status)
    rows = await session.execute(query.order_by(GestureSubmission.id.desc()).limit(page_size).offset((page - 1) * page_size))
    counts = dict((await session.execute(select(GestureSubmission.status, func.count()).group_by(GestureSubmission.status))).all())
    return {
        "items": [submission_item(item, name) for item, name in rows],
        "total": await session.scalar(total_query) or 0,
        "page": page,
        "page_size": page_size,
        "counts": {key: counts.get(key, 0) for key in ("pending", "approved", "rejected")},
    }


async def lock_pending(session: AsyncSession, submission_id: int) -> GestureSubmission:
    """The row is locked, so two admins reviewing the same submission cannot both succeed."""
    submission = await session.scalar(select(GestureSubmission).where(GestureSubmission.id == submission_id).with_for_update())
    if submission is None:
        raise HTTPException(status_code=404, detail="Kiriman tidak ditemukan")
    if submission.status != "pending":
        raise HTTPException(status_code=409, detail="Kiriman ini sudah diperiksa")
    return submission


@router.post("/submissions/{submission_id}/approve")
async def approve(submission_id: int, data: ApproveInput, admin: Admin, session: Session) -> dict:
    submission = await lock_pending(session, submission_id)
    label = data.label or submission.meaning
    category = data.category or submission.category
    gesture = await session.scalar(select(Gesture).where(Gesture.label == label, Gesture.category == category))
    if gesture is None:
        gesture = Gesture(label=label, category=category)
        session.add(gesture)
        await session.flush()
    try:
        file_name = gesture_files.save("library", gesture_files.read("submissions", submission.file_name))
    except FileNotFoundError as error:
        raise HTTPException(status_code=409, detail="Berkas kiriman sudah tidak ada") from error
    session.add(
        GestureSample(
            gesture_id=gesture.id,
            submission_id=submission.id,
            file_name=file_name,
            content_type=submission.content_type,
            size_bytes=submission.size_bytes,
            created_by=admin.id,
        )
    )
    submission.status = "approved"
    submission.reviewed_by = admin.id
    submission.reviewed_at = datetime.now(UTC)
    try:
        await session.commit()
    except Exception:
        gesture_files.delete("library", file_name)
        raise
    await log_event("admin", "submission_approved", "ok", user_id=admin.id, label=label)
    return submission_item(submission)


@router.post("/submissions/{submission_id}/reject")
async def reject(submission_id: int, data: RejectInput, admin: Admin, session: Session) -> dict:
    submission = await lock_pending(session, submission_id)
    submission.status = "rejected"
    submission.reject_reason = data.reason
    submission.reviewed_by = admin.id
    submission.reviewed_at = datetime.now(UTC)
    await session.commit()
    await log_event("admin", "submission_rejected", "ok", user_id=admin.id, label=submission.meaning)
    return submission_item(submission)


# --- Library -----------------------------------------------------------------------------------


@router.get("/gestures")
async def gestures(
    session: Session,
    _: Admin,
    q: Annotated[str, Query(max_length=100)] = "",
    category: Annotated[Category | None, Query()] = None,
) -> dict:
    counts = select(GestureSample.gesture_id, func.count().label("n")).group_by(GestureSample.gesture_id).subquery()
    query = select(Gesture, func.coalesce(counts.c.n, 0)).join(counts, counts.c.gesture_id == Gesture.id, isouter=True)
    if q.strip():
        escaped = re.sub(r"([\\%_])", r"\\\1", q.strip())
        query = query.where(Gesture.label.ilike(f"%{escaped}%", escape="\\"))
    if category:
        query = query.where(Gesture.category == category)
    rows = (await session.execute(query.order_by(Gesture.category, Gesture.label))).all()
    return {"items": [gesture_item(gesture, count) for gesture, count in rows]}


@router.post("/gestures", status_code=201)
async def create_gesture(data: GestureInput, admin: Admin, session: Session) -> dict:
    gesture = Gesture(label=data.label, category=data.category)
    session.add(gesture)
    try:
        await session.commit()
    except IntegrityError as error:
        raise HTTPException(status_code=409, detail="Gestur dengan label dan kategori itu sudah ada") from error
    await log_event("admin", "gesture_created", "ok", user_id=admin.id, label=gesture.label)
    return gesture_item(gesture, 0)


async def get_gesture(session: AsyncSession, gesture_id: int) -> Gesture:
    gesture = await session.get(Gesture, gesture_id)
    if gesture is None:
        raise HTTPException(status_code=404, detail="Gestur tidak ditemukan")
    return gesture


@router.patch("/gestures/{gesture_id}")
async def update_gesture(gesture_id: int, data: GesturePatch, admin: Admin, session: Session) -> dict:
    gesture = await get_gesture(session, gesture_id)
    gesture.label = data.label or gesture.label
    gesture.category = data.category or gesture.category
    try:
        await session.commit()
    except IntegrityError as error:
        raise HTTPException(status_code=409, detail="Gestur dengan label dan kategori itu sudah ada") from error
    count = await session.scalar(select(func.count()).select_from(GestureSample).where(GestureSample.gesture_id == gesture.id))
    await log_event("admin", "gesture_updated", "ok", user_id=admin.id, label=gesture.label)
    return gesture_item(gesture, count or 0)


@router.delete("/gestures/{gesture_id}", status_code=204)
async def delete_gesture(gesture_id: int, admin: Admin, session: Session) -> None:
    gesture = await get_gesture(session, gesture_id)
    files = list(await session.scalars(select(GestureSample.file_name).where(GestureSample.gesture_id == gesture.id)))
    label = gesture.label
    await session.delete(gesture)  # samples go with it (ON DELETE CASCADE)
    await session.commit()
    for file_name in files:
        gesture_files.delete("library", file_name)
    await log_event("admin", "gesture_deleted", "ok", user_id=admin.id, label=label)


@router.get("/gestures/{gesture_id}/samples")
async def samples(gesture_id: int, session: Session, _: Admin) -> dict:
    await get_gesture(session, gesture_id)
    rows = await session.scalars(select(GestureSample).where(GestureSample.gesture_id == gesture_id).order_by(GestureSample.id.desc()))
    return {"items": [sample_item(sample) for sample in rows]}


@router.post("/gestures/{gesture_id}/samples", status_code=201)
async def add_sample(gesture_id: int, admin: Admin, session: Session, file: Annotated[UploadFile, File()]) -> dict:
    gesture = await get_gesture(session, gesture_id)
    cleaned = await read_upload(file)
    file_name = gesture_files.save("library", cleaned)
    sample = GestureSample(
        gesture_id=gesture.id,
        file_name=file_name,
        content_type=gesture_files.STORED_TYPE,
        size_bytes=len(cleaned),
        created_by=admin.id,
    )
    session.add(sample)
    try:
        await session.commit()
    except Exception:
        gesture_files.delete("library", file_name)
        raise
    await session.refresh(sample)
    await log_event("admin", "sample_added", "ok", user_id=admin.id, label=gesture.label)
    return sample_item(sample)


@router.delete("/gestures/{gesture_id}/samples/{sample_id}", status_code=204)
async def delete_sample(gesture_id: int, sample_id: int, admin: Admin, session: Session) -> None:
    sample = await session.scalar(select(GestureSample).where(GestureSample.id == sample_id, GestureSample.gesture_id == gesture_id))
    if sample is None:
        raise HTTPException(status_code=404, detail="Sampel tidak ditemukan")
    file_name = sample.file_name
    gesture = await session.get(Gesture, gesture_id)
    await session.delete(sample)
    await session.commit()
    gesture_files.delete("library", file_name)
    await log_event("admin", "sample_deleted", "ok", user_id=admin.id, label=gesture.label if gesture else None)


def safe_part(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "_", text).strip("_") or "x"


@router.get("/gestures-export.zip")
async def export_zip(session: Session, admin: Admin, background: BackgroundTasks) -> FileResponse:
    """All library samples as <category>/<label>/<id>.jpg, ready for a training run. Capped at EXPORT_LIMIT."""
    rows = (
        await session.execute(
            select(Gesture.category, Gesture.label, GestureSample.id, GestureSample.file_name)
            .join(GestureSample, GestureSample.gesture_id == Gesture.id)
            .order_by(Gesture.category, Gesture.label, GestureSample.id)
            .limit(EXPORT_LIMIT)
        )
    ).all()
    archive = tempfile.NamedTemporaryFile(suffix=".zip", delete=False)  # noqa: SIM115 - removed after the response
    archive.close()

    def build() -> None:
        with zipfile.ZipFile(archive.name, "w", zipfile.ZIP_STORED) as bundle:
            for category, label, sample_id, file_name in rows:
                try:
                    bundle.write(gesture_files.path_for("library", file_name), f"{category}/{safe_part(label)}/{sample_id}.jpg")
                except FileNotFoundError:
                    continue

    await asyncio.to_thread(build)
    background.add_task(os.unlink, archive.name)
    await log_event("admin", "library_exported", "ok", user_id=admin.id, label=f"{len(rows)} sampel")
    return FileResponse(archive.name, media_type="application/zip", filename="pustaka-gestur.zip", background=background)
