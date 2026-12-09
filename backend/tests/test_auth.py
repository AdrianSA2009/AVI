"""Integration tests against a running API with its database (docker compose up).

Run from the repository root: python -m pytest backend/tests/test_auth.py
Registers throwaway accounts ending in @uji.example.
"""

import os
import uuid

import httpx
import pytest

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
PASSWORD = "sandi-uji-12345"


@pytest.fixture
def client():
    with httpx.Client(base_url=f"{BASE_URL}/api/v1/auth", timeout=20) as session:
        try:
            session.get("/me")
        except httpx.TransportError:
            pytest.skip(f"API tidak berjalan di {BASE_URL}")
        yield session


def new_account(**override):
    account = {"name": "Akun Uji", "email": f"{uuid.uuid4().hex}@uji.example", "password": PASSWORD, "role": "sign"}
    return {**account, **override}


def test_register_login_logout(client):
    account = new_account()
    created = client.post("/register", json=account)
    assert created.status_code == 201
    assert created.json()["user"]["role"] == "sign"
    assert "password" not in created.text
    cookie = created.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    assert client.get("/me").json()["email"] == account["email"]

    assert client.post("/logout").status_code == 204
    assert client.get("/me").status_code == 401

    login = client.post("/login", json={"email": account["email"].upper(), "password": PASSWORD})
    assert login.status_code == 200
    assert client.get("/me").status_code == 200


def test_duplicate_email_rejected(client):
    account = new_account()
    assert client.post("/register", json=account).status_code == 201
    assert client.post("/register", json=account).status_code == 409


@pytest.mark.parametrize(
    "override",
    [{"role": "admin"}, {"password": "pendek"}, {"email": "bukan-email"}, {"name": "   "}],
)
def test_invalid_registration_rejected(client, override):
    assert client.post("/register", json=new_account(**override)).status_code == 422


def test_forged_cookie_rejected(client):
    client.cookies.set("sibi_session", "token-palsu")
    assert client.get("/me").status_code == 401


def test_wrong_password_then_rate_limit(client):
    account = new_account()
    client.post("/register", json=account)
    wrong = {"email": account["email"], "password": "salah-sekali-123"}
    for _ in range(5):
        assert client.post("/login", json=wrong).status_code == 401
    assert client.post("/login", json=wrong).status_code == 429
    unknown = {"email": "tidak-ada@uji.example", "password": PASSWORD}
    assert client.post("/login", json=unknown).status_code == 401
