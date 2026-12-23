"""Gesture photos sent by sign-language users, and the media endpoint for them."""

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import gesture_files
from app.activity import log_event
from app.auth import current_user, require_role
from app.db import GestureSample, GestureSubmission, User, get_session

Category = Literal["huruf", "kata", "imbuhan"]
Session = Annotated[AsyncSession, Depends(get_session)]
Sender = Annotated[User, Depends(require_role("sign"))]

MAX_PER_HOUR = 10
MAX_PENDING = 20

router = APIRouter(prefix="/api/v1/gestures", tags=["gestures"])


def submission_item(item: GestureSubmission, user_name: str | None = None) -> dict:
    return {
        "id": item.id,
        "meaning": item.meaning,
        "category": item.category,
        "note": item.note,
        "status": item.status,
        "reject_reason": item.reject_reason,
        "created_at": item.created_at.isoformat(),
        "reviewed_at": item.reviewed_at.isoformat() if item.reviewed_at else None,
        "image_url": f"/gestures/media/submissions/{item.id}",
        "user": user_name,
    }


async def read_upload(file: UploadFile) -> bytes:
    data = await file.read(gesture_files.MAX_UPLOAD_BYTES + 1)
    try:
        return await asyncio.to_thread(gesture_files.clean_image, data)  # decoding is CPU work
    except gesture_files.InvalidImage as error:
        status = 413 if "5 MB" in str(error) else 422
        raise HTTPException(status_code=status, detail=str(error)) from error


@router.post("/submissions", status_code=201)
async def submit(
    user: Sender,
    session: Session,
    file: Annotated[UploadFile, File()],
    meaning: Annotated[str, Form(min_length=1, max_length=100)],
    category: Annotated[Category, Form()],
    consent: Annotated[bool, Form()],
    note: Annotated[str, Form(max_length=500)] = "",
) -> dict:
    meaning = meaning.strip()
    if not meaning:
        raise HTTPException(status_code=422, detail="Arti gestur wajib diisi")
    if not consent:
        raise HTTPException(status_code=422, detail="Centang pernyataan persetujuan terlebih dahulu")

    since = datetime.now(UTC) - timedelta(hours=1)
    recent = await session.scalar(
        select(func.count()).select_from(GestureSubmission).where(GestureSubmission.user_id == user.id, GestureSubmission.created_at > since)
    )
    pending = await session.scalar(
        select(func.count()).select_from(GestureSubmission).where(GestureSubmission.user_id == user.id, GestureSubmission.status == "pending")
    )
    if (recent or 0) >= MAX_PER_HOUR:
        raise HTTPException(status_code=429, detail="Terlalu banyak kiriman dalam satu jam. Coba lagi nanti.")
    if (pending or 0) >= MAX_PENDING:
        raise HTTPException(status_code=429, detail="Masih ada terlalu banyak kiriman yang menunggu. Tunggu admin memeriksanya.")

    cleaned = await read_upload(file)
    file_name = gesture_files.save("submissions", cleaned)
    submission = GestureSubmission(
        user_id=user.id,
        meaning=meaning,
        category=category,
        note=note.strip(),
        file_name=file_name,
        content_type=gesture_files.STORED_TYPE,
        size_bytes=len(cleaned),
    )
    session.add(submission)
    try:
        await session.commit()
    except Exception:
        gesture_files.delete("submissions", file_name)
        raise
    await session.refresh(submission)
    return submission_item(submission)


@router.get("/submissions/mine")
async def mine(user: Sender, session: Session) -> dict:
    rows = await session.scalars(
        select(GestureSubmission).where(GestureSubmission.user_id == user.id).order_by(GestureSubmission.id.desc()).limit(100)
    )
    return {"items": [submission_item(item) for item in rows]}


@router.delete("/submissions/{submission_id}", status_code=204)
async def withdraw(submission_id: int, user: Sender, session: Session) -> None:
    submission = await session.scalar(
        select(GestureSubmission).where(GestureSubmission.id == submission_id, GestureSubmission.user_id == user.id).with_for_update()
    )
    if submission is None:
        raise HTTPException(status_code=404, detail="Kiriman tidak ditemukan")
    if submission.status != "pending":
        raise HTTPException(status_code=409, detail="Hanya kiriman yang masih menunggu yang bisa ditarik")
    file_name = submission.file_name
    await session.delete(submission)
    await session.commit()
    gesture_files.delete("submissions", file_name)


def image_response(data: bytes) -> Response:
    return Response(
        data,
        media_type=gesture_files.STORED_TYPE,
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300"},
    )


@router.get("/media/submissions/{submission_id}")
async def submission_image(submission_id: int, user: Annotated[User, Depends(current_user)], session: Session) -> Response:
    submission = await session.get(GestureSubmission, submission_id)
    # Someone else's submission looks the same as one that does not exist.
    if submission is None or (user.role != "admin" and submission.user_id != user.id):
        raise HTTPException(status_code=404, detail="Foto tidak ditemukan")
    try:
        return image_response(gesture_files.read("submissions", submission.file_name))
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Foto tidak ditemukan") from error


@router.get("/media/samples/{sample_id}")
async def sample_image(sample_id: int, _: Annotated[User, Depends(require_role("admin"))], session: Session) -> Response:
    sample = await session.get(GestureSample, sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="Foto tidak ditemukan")
    try:
        return image_response(gesture_files.read("library", sample.file_name))
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Foto tidak ditemukan") from error
