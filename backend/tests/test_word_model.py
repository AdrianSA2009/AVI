"""Integration tests for the SIBINet word classifier against a running API.

Run from the repository root: python -m pytest backend/tests/test_word_model.py
A synthetic image only checks the code path, not real-world camera accuracy.
"""

import io
import os
import uuid

import httpx
import pytest
from PIL import Image

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
PASSWORD = "sandi-uji-12345"


def logged_in_client(role: str = "sign") -> httpx.Client:
    session = httpx.Client(base_url=BASE_URL, timeout=60)
    response = session.post(
        "/api/v1/auth/register",
        json={"name": "Akun Uji", "email": f"{uuid.uuid4().hex}@uji.example", "password": PASSWORD, "role": role},
    )
    assert response.status_code == 201
    session.base_url = httpx.URL(f"{BASE_URL}/api/v1")
    return session


@pytest.fixture
def client():
    try:
        session = logged_in_client()
    except httpx.TransportError:
        pytest.skip(f"API tidak berjalan di {BASE_URL}")
    yield session
    session.close()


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


@pytest.mark.parametrize("method, path", [("get", "/model"), ("get", "/word-model"), ("post", "/predict"), ("post", "/predict-word")])
def test_inference_requires_login(client, method, path):
    with httpx.Client(base_url=f"{BASE_URL}/api/v1", timeout=30) as anonymous:
        assert getattr(anonymous, method)(path).status_code == 401


def test_general_role_may_use_inference():
    general = logged_in_client("general")
    assert general.get("/word-model").status_code == 200
    general.close()


def test_inference_is_rate_limited(client):
    statuses = [
        client.post("/predict-word", files={"image": ("f.txt", b"x", "text/plain")}).status_code for _ in range(40)
    ]
    assert 429 in statuses
