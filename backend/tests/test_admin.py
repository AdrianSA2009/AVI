"""Integration tests for the admin statistics endpoint against a running API.

Run from the repository root: python -m pytest backend/tests/test_admin.py
The admin tests need SIBI_ADMIN_EMAIL and SIBI_ADMIN_PASSWORD (admin accounts cannot self-register).
"""

import json
import os
import uuid

import httpx
import pytest
from websockets.sync.client import connect

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
WS_URL = BASE_URL.replace("http", "ws", 1)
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


def register(role: str) -> httpx.Client:
    client = httpx.Client(base_url=BASE_URL, timeout=20)
    response = client.post(
        "/api/v1/auth/register",
        json={"name": "Akun Uji", "email": f"{uuid.uuid4().hex}@uji.example", "password": PASSWORD, "role": role},
    )
    assert response.status_code == 201
    return client


def admin_client() -> httpx.Client:
    client = httpx.Client(base_url=BASE_URL, timeout=20)
    login = client.post(
        "/api/v1/auth/login",
        json={"email": os.environ["SIBI_ADMIN_EMAIL"], "password": os.environ["SIBI_ADMIN_PASSWORD"]},
    )
    assert login.status_code == 200
    return client


def test_stats_requires_admin():
    with httpx.Client(base_url=BASE_URL, timeout=20) as anonymous:
        assert anonymous.get("/api/v1/admin/stats").status_code == 401
    for role in ("sign", "general"):
        assert register(role).get("/api/v1/admin/stats").status_code == 403


@needs_admin
def test_stats_shape_and_counts_follow_activity():
    admin = admin_client()
    before = admin.get("/api/v1/admin/stats").json()
    assert len(before["daily"]) == 7
    assert before["daily"] == sorted(before["daily"], key=lambda item: item["date"])
    assert before["messages"]["last_7_days"] == sum(item["messages"] for item in before["daily"])

    sign, general = register("sign"), register("general")
    code = sign.post("/api/v1/conversations").json()["code"]
    conversation_id = general.post("/api/v1/conversations/join", json={"code": code}).json()["id"]
    cookie = "; ".join(f"{name}={value}" for name, value in sign.cookies.items())
    with connect(
        f"{WS_URL}/api/v1/conversations/{conversation_id}/ws",
        additional_headers={"Cookie": cookie, "Origin": "http://localhost:3000"},
        open_timeout=10,
    ) as socket:
        socket.recv(timeout=10)  # history
        for text in ("satu", "dua"):
            socket.send(json.dumps({"type": "message", "text": text}))
            while json.loads(socket.recv(timeout=10))["type"] != "message":
                pass

    after = admin.get("/api/v1/admin/stats").json()
    assert after["users"]["sign"] == before["users"]["sign"] + 1
    assert after["users"]["general"] == before["users"]["general"] + 1
    assert after["messages"]["total"] == before["messages"]["total"] + 2
    assert after["messages"]["by_source_7_days"]["sign"] == before["messages"]["by_source_7_days"]["sign"] + 2
    assert after["daily"][-1]["messages"] == before["daily"][-1]["messages"] + 2
    assert after["conversations"]["active"] == before["conversations"]["active"] + 1
    sign.post(f"/api/v1/conversations/{conversation_id}/leave")
