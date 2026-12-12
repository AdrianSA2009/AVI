"""Integration tests for the SIBINet word classifier against a running API.

Run from the repository root: python -m pytest backend/tests/test_word_model.py
A synthetic image only checks the code path, not real-world camera accuracy.
"""

import io
import os

import httpx
import pytest
from PIL import Image

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")


@pytest.fixture
def client():
    with httpx.Client(base_url=f"{BASE_URL}/api/v1", timeout=60) as session:
        try:
            session.get("/word-model")
        except httpx.TransportError:
            pytest.skip(f"API tidak berjalan di {BASE_URL}")
        yield session


def png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (320, 240), (120, 90, 60)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_word_model_lists_50_word_classes(client):
    body = client.get("/word-model").json()
    classes = set(body["classes"])
    assert body["count"] == 50
    assert {"Aku", "Kamu", "Makan", "Tidur"} <= classes
    assert not set("ABCDEFGHIJKLMNPQRSTUVWXY") & classes


def test_predict_word_returns_top3(client):
    response = client.post("/predict-word", files={"image": ("f.png", png_bytes(), "image/png")})
    assert response.status_code == 200
    predictions = response.json()["predictions"]
    assert len(predictions) == 3
    assert all(0 <= item["confidence"] <= 1 for item in predictions)
    assert predictions[0]["confidence"] >= predictions[1]["confidence"]


def test_predict_word_rejects_non_image(client):
    response = client.post("/predict-word", files={"image": ("f.txt", b"bukan gambar", "text/plain")})
    assert response.status_code == 415
