import time
from collections import deque
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.auth import require_role
from app.activity import log_event, recognition_status
from app.db import User
from app.inference import classify_frame, load_model, load_word_model, predict_frame

RATE_LIMIT_REQUESTS = 10
RATE_LIMIT_SECONDS = 2  # the camera sends about 2.5 frames per second, so this leaves room
_recent_calls: dict[int, deque[float]] = {}  # in memory only, reset on restart


async def inference_user(user: Annotated[User, Depends(require_role("sign", "general", "admin"))]) -> User:
    """Inference runs on the CPU: it needs a login and is limited per user."""
    now = time.monotonic()
    calls = _recent_calls.setdefault(user.id, deque())
    while calls and now - calls[0] > RATE_LIMIT_SECONDS:
        calls.popleft()
    if len(calls) >= RATE_LIMIT_REQUESTS:
        raise HTTPException(status_code=429, detail="Terlalu banyak permintaan. Coba lagi sebentar.")
    calls.append(now)
    return user


router = APIRouter(prefix="/api/v1", dependencies=[Depends(inference_user)])


@router.get("/model", tags=["inference"])
async def model_info() -> dict[str, object]:
    model = load_model()
    return {"classes": list(model.names.values()), "count": len(model.names)}


@router.get("/word-model", tags=["inference"])
async def word_model_info() -> dict[str, object]:
    model = load_word_model()
    return {"classes": list(model.names.values()), "count": len(model.names)}


@router.post("/predict-word", tags=["inference"])
async def predict_word(
    image: Annotated[UploadFile, File()], user: Annotated[User, Depends(inference_user)]
) -> dict[str, list[dict[str, str | float]]]:
    contents = await read_image(image)
    started = time.perf_counter()
    predictions = classify_frame(contents)
    await log_recognition("predict_word", user, predictions, started)
    return {"predictions": predictions}


async def log_recognition(event: str, user: User, predictions: list[dict], started: float) -> None:
    label, confidence, status = recognition_status(predictions)
    latency_ms = round((time.perf_counter() - started) * 1000)
    await log_event("recognition", event, status, user_id=user.id, label=label, confidence=confidence, latency_ms=latency_ms)


async def read_image(image: UploadFile) -> bytes:
    if image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="Gunakan gambar JPEG, PNG, atau WebP")
    contents = await image.read(4 * 1024 * 1024 + 1)
    if len(contents) > 4 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Ukuran gambar maksimal 4 MiB")
    return contents


@router.post("/predict", tags=["inference"])
async def predict(
    image: Annotated[UploadFile, File()], user: Annotated[User, Depends(inference_user)]
) -> dict[str, list[dict[str, str | float | list[float]]]]:
    contents = await read_image(image)
    started = time.perf_counter()
    predictions = predict_frame(contents)
    await log_recognition("predict", user, predictions, started)
    return {"predictions": predictions}
