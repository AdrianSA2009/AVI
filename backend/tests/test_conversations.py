"""Integration tests for conversation pairing against a running API with its database (docker compose up).

Run from the repository root: python -m pytest backend/tests/test_conversations.py
Registers throwaway accounts ending in @uji.example. The admin test runs only when
SIBI_ADMIN_EMAIL and SIBI_ADMIN_PASSWORD are set.
"""

import os
import uuid

import httpx
import pytest

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
PASSWORD = "sandi-uji-12345"
PREFIX = "/api/v1/conversations"


def make_client() -> httpx.Client:
    return httpx.Client(base_url=BASE_URL, timeout=20)


def register(role: str) -> httpx.Client:
    client = make_client()
    response = client.post(
        "/api/v1/auth/register",
        json={"name": "Akun Uji", "email": f"{uuid.uuid4().hex}@uji.example", "password": PASSWORD, "role": role},
    )
    assert response.status_code == 201
    return client


@pytest.fixture(scope="module", autouse=True)
def api_available():
    try:
        with make_client() as client:
            client.get("/health")
    except httpx.TransportError:
        pytest.skip(f"API tidak berjalan di {BASE_URL}")


@pytest.fixture
def pair():
    clients = [register("sign"), register("general")]
    yield clients
    for client in clients:
        client.close()


def create(client: httpx.Client) -> dict:
    response = client.post(PREFIX)
    assert response.status_code == 201, response.text
    return response.json()


def test_create_returns_code_for_creator_only(pair):
    sign, general = pair
    created = create(sign)
    assert created["status"] == "waiting"
    assert len(created["code"]) == 6 and created["code"].isalnum() and created["code"].isupper()
    assert created["expires_at"] is not None
    assert [member["role"] for member in created["members"]] == ["sign"]
    assert "email" not in sign.get(f"{PREFIX}/current").text
    assert general.get(f"{PREFIX}/current").status_code == 404


def test_join_activates_conversation(pair):
    sign, general = pair
    created = create(sign)
    joined = general.post(f"{PREFIX}/join", json={"code": created["code"].lower()})  # lowercase accepted
    assert joined.status_code == 200, joined.text
    body = joined.json()
    assert body["id"] == created["id"] and body["status"] == "active"
    assert body["code"] is None and body["expires_at"] is None
    assert {member["role"] for member in body["members"]} == {"sign", "general"}
    assert sign.get(f"{PREFIX}/current").json()["status"] == "active"


def test_wrong_code_rejected_and_limited(pair):
    _, general = pair
    for _ in range(5):
        assert general.post(f"{PREFIX}/join", json={"code": "AAAAAA"}).status_code == 404
    assert general.post(f"{PREFIX}/join", json={"code": "AAAAAA"}).status_code == 429


@pytest.mark.parametrize("code", ["ABC", "ABCDEFG", ""])
def test_malformed_code_rejected(pair, code):
    assert pair[1].post(f"{PREFIX}/join", json={"code": code}).status_code == 422


def test_same_role_rejected():
    first, second = register("sign"), register("sign")
    created = create(first)
    assert second.post(f"{PREFIX}/join", json={"code": created["code"]}).status_code == 409
    assert first.get(f"{PREFIX}/current").json()["status"] == "waiting"


def test_creator_cannot_join_own_session_or_create_second(pair):
    sign, _ = pair
    created = create(sign)
    assert sign.post(f"{PREFIX}/join", json={"code": created["code"]}).status_code == 409
    assert sign.post(PREFIX).status_code == 409


def test_full_session_rejects_third_person(pair):
    sign, general = pair
    created = create(sign)
    assert general.post(f"{PREFIX}/join", json={"code": created["code"]}).status_code == 200
    third = register("general")
    assert third.post(f"{PREFIX}/join", json={"code": created["code"]}).status_code == 404


def test_leave_ends_session_and_frees_users(pair):
    sign, general = pair
    created = create(sign)
    general.post(f"{PREFIX}/join", json={"code": created["code"]})
    left = general.post(f"{PREFIX}/{created['id']}/leave")
    assert left.status_code == 200 and left.json()["status"] == "ended"
    assert sign.get(f"{PREFIX}/current").status_code == 404
    assert sign.post(PREFIX).status_code == 201


def test_leave_by_non_member_rejected(pair):
    sign, general = pair
    created = create(sign)
    assert general.post(f"{PREFIX}/{created['id']}/leave").status_code == 404


def test_requires_login():
    with make_client() as anonymous:
        assert anonymous.post(PREFIX).status_code == 401
        assert anonymous.post(f"{PREFIX}/join", json={"code": "ABCDEF"}).status_code == 401
        assert anonymous.get(f"{PREFIX}/current").status_code == 401


@pytest.mark.skipif(
    not (os.environ.get("SIBI_ADMIN_EMAIL") and os.environ.get("SIBI_ADMIN_PASSWORD")),
    reason="SIBI_ADMIN_EMAIL/SIBI_ADMIN_PASSWORD belum diatur",
)
def test_admin_rejected():
    with make_client() as admin:
        login = admin.post(
            "/api/v1/auth/login",
            json={"email": os.environ["SIBI_ADMIN_EMAIL"], "password": os.environ["SIBI_ADMIN_PASSWORD"]},
        )
        assert login.status_code == 200
        assert admin.post(PREFIX).status_code == 403
