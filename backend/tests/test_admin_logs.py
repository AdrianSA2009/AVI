"""Integration tests for the admin activity log against a running API.

Run from the repository root: python -m pytest backend/tests/test_admin_logs.py
The admin tests need SIBI_ADMIN_EMAIL and SIBI_ADMIN_PASSWORD (admin accounts cannot self-register).
"""

import io
import os
import uuid

import httpx
import pytest
from PIL import Image

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
PASSWORD = "sandi-uji-12345"
needs_admin = pytest.mark.skipif(
    not (os.environ.get("SIBI_ADMIN_EMAIL") and os.environ.get("SIBI_ADMIN_PASSWORD")),
    reason="SIBI_ADMIN_EMAIL/SIBI_ADMIN_PASSWORD belum diatur",
)


@pytest.fixture(scope="module", autouse=True)
def api_available():
    try:
        httpx.get(f"{BASE_URL}/health", timeout=10)
    except httpx.TransportError:
        pytest.skip(f"API tidak berjalan di {BASE_URL}")


def register(role: str = "sign", name: str = "Akun Uji") -> tuple[httpx.Client, str]:
    client = httpx.Client(base_url=BASE_URL, timeout=60)
    email = f"{uuid.uuid4().hex}@uji.example"
    response = client.post("/api/v1/auth/register", json={"name": name, "email": email, "password": PASSWORD, "role": role})
    assert response.status_code == 201
    return client, email


def admin_client() -> httpx.Client:
    client = httpx.Client(base_url=BASE_URL, timeout=60)
    login = client.post(
        "/api/v1/auth/login",
        json={"email": os.environ["SIBI_ADMIN_EMAIL"], "password": os.environ["SIBI_ADMIN_PASSWORD"]},
    )
    assert login.status_code == 200
    return client


def png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (320, 240), (120, 90, 60)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_log_endpoints_require_admin():
    paths = ("/api/v1/admin/logs", "/api/v1/admin/logs/summary", "/api/v1/admin/logs/export.csv")
    with httpx.Client(base_url=BASE_URL, timeout=20) as anonymous:
        assert all(anonymous.get(path).status_code == 401 for path in paths)
    client, _ = register("general")
    assert all(client.get(path).status_code == 403 for path in paths)


@needs_admin
def test_recognition_is_logged_without_the_image():
    admin = admin_client()
    user, _ = register("sign", name="Pencatat Uji")
    assert user.post("/api/v1/predict-word", files={"image": ("f.png", png_bytes(), "image/png")}).status_code == 200

    items = admin.get("/api/v1/admin/logs", params={"kind": "recognition", "page_size": 5}).json()["items"]
    entry = next(item for item in items if item["user"] == "Pencatat Uji")
    assert entry["event"] == "predict_word"
    assert entry["label"] and 0 <= entry["confidence"] <= 1
    assert isinstance(entry["latency_ms"], int) and entry["latency_ms"] >= 0
    assert entry["status"] in ("ok", "unrecognized")
    assert set(entry) == {"id", "created_at", "kind", "event", "user", "label", "confidence", "latency_ms", "status"}


@needs_admin
def test_login_results_are_logged_and_mistyped_email_is_not_stored():
    admin = admin_client()
    user, email = register("general", name="Pemasuk Uji")
    with httpx.Client(base_url=BASE_URL, timeout=20) as anonymous:
        assert anonymous.post("/api/v1/auth/login", json={"email": email, "password": "salah-sekali-1"}).status_code == 401
        ghost = f"{uuid.uuid4().hex}@tidak-ada.example"
        assert anonymous.post("/api/v1/auth/login", json={"email": ghost, "password": "salah-sekali-1"}).status_code == 401
        assert anonymous.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).status_code == 200

    items = admin.get("/api/v1/admin/logs", params={"kind": "auth", "page_size": 20}).json()["items"]
    mine = [item for item in items if item["user"] == "Pemasuk Uji"]
    assert {"register", "login_failed", "login_ok"} <= {item["event"] for item in mine}
    assert next(item for item in mine if item["event"] == "login_failed")["status"] == "failed"
    assert any(item["event"] == "login_failed" and item["user"] is None for item in items)  # the mistyped email
    assert ghost not in admin.get("/api/v1/admin/logs/export.csv", params={"kind": "auth"}).text


@needs_admin
def test_filters_and_pagination():
    admin = admin_client()
    user, _ = register("sign")
    for _ in range(3):
        user.post("/api/v1/predict-word", files={"image": ("f.png", png_bytes(), "image/png")})

    page1 = admin.get("/api/v1/admin/logs", params={"kind": "recognition", "page": 1, "page_size": 2}).json()
    page2 = admin.get("/api/v1/admin/logs", params={"kind": "recognition", "page": 2, "page_size": 2}).json()
    assert len(page1["items"]) == 2 and page1["total"] >= 3 and page1["page_size"] == 2
    assert not {item["id"] for item in page1["items"]} & {item["id"] for item in page2["items"]}
    assert [item["id"] for item in page1["items"]] == sorted((item["id"] for item in page1["items"]), reverse=True)
    assert all(item["kind"] == "recognition" for item in page1["items"])
    failed = admin.get("/api/v1/admin/logs", params={"status": "failed"}).json()["items"]
    assert failed and all(item["status"] == "failed" for item in failed)
    assert admin.get("/api/v1/admin/logs", params={"kind": "nonsense"}).status_code == 422
    assert admin.get("/api/v1/admin/logs", params={"days": 90}).status_code == 422
    assert admin.get("/api/v1/admin/logs", params={"page_size": 1000}).status_code == 422


@needs_admin
def test_summary_matches_the_list():
    admin = admin_client()
    summary = admin.get("/api/v1/admin/logs/summary", params={"days": 7}).json()
    listed = admin.get("/api/v1/admin/logs", params={"days": 7, "page_size": 1}).json()
    assert summary["total"] == listed["total"] == sum(summary["by_status"].values())
    recognition = summary["recognition"]
    assert recognition["total"] == admin.get("/api/v1/admin/logs", params={"kind": "recognition"}).json()["total"]
    if recognition["total"]:
        assert 0 <= recognition["average_confidence"] <= 1
        assert 0 <= recognition["unrecognized_percent"] <= 100
        assert recognition["p95_latency_ms"] >= 0


@needs_admin
def test_csv_export_neutralizes_formulas():
    admin = admin_client()
    user, _ = register("sign", name="=HYPERLINK(1)")
    user.post("/api/v1/predict-word", files={"image": ("f.png", png_bytes(), "image/png")})
    response = admin.get("/api/v1/admin/logs/export.csv", params={"kind": "recognition"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]
    lines = response.text.splitlines()
    assert lines[0] == "waktu,jenis,kejadian,pengguna,hasil,keyakinan,latensi_ms,status"
    assert "'=HYPERLINK(1)" in response.text
    assert ",=HYPERLINK" not in response.text
