from typing import Annotated

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.inference import classify_frame, load_model, load_word_model, predict_frame

router = APIRouter(prefix="/api/v1")


@router.get("/model", tags=["inference"])
async def model_info() -> dict[str, object]:
    model = load_model()
    return {"classes": list(model.names.values()), "count": len(model.names)}


@router.get("/word-model", tags=["inference"])
async def word_model_info() -> dict[str, object]:
    model = load_word_model()
    return {"classes": list(model.names.values()), "count": len(model.names)}


@router.post("/predict-word", tags=["inference"])
async def predict_word(image: Annotated[UploadFile, File()]) -> dict[str, list[dict[str, str | float]]]:
    contents = await read_image(image)
    return {"predictions": classify_frame(contents)}


async def read_image(image: UploadFile) -> bytes:
    if image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="Gunakan gambar JPEG, PNG, atau WebP")
    contents = await image.read(4 * 1024 * 1024 + 1)
    if len(contents) > 4 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Ukuran gambar maksimal 4 MiB")
    return contents


@router.post("/predict", tags=["inference"])
async def predict(image: Annotated[UploadFile, File()]) -> dict[str, list[dict[str, str | float | list[float]]]]:
    return {"predictions": predict_frame(await read_image(image))}
