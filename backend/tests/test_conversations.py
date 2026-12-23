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


# ---- random pairing ----
# A search nobody matched keeps waiting for 2 minutes and would be matched by the next test,
# so every test cancels the searches it leaves behind.

def cancel_search(*clients: httpx.Client) -> None:
    for client in clients:
        current = client.get(f"{PREFIX}/current")
        if current.status_code == 200 and current.json()["status"] == "waiting":
            client.post(f"{PREFIX}/{current.json()['id']}/leave")


def test_random_pairs_opposite_roles():
    sign, general = register("sign"), register("general")
    try:
        searching = sign.post(f"{PREFIX}/random")
        assert searching.status_code == 200, searching.text
        waiting = searching.json()
        assert waiting["status"] == "waiting" and waiting["mode"] == "random" and waiting["code"] is None
        assert waiting["expires_at"] is not None

        paired = general.post(f"{PREFIX}/random").json()
        assert paired["id"] == waiting["id"] and paired["status"] == "active"
        assert {member["role"] for member in paired["members"]} == {"sign", "general"}
        assert sign.get(f"{PREFIX}/current").json()["status"] == "active"
        assert "email" not in sign.get(f"{PREFIX}/current").text
    finally:
        cancel_search(sign, general)


def test_random_never_pairs_same_roles():
    first, second = register("sign"), register("sign")
    try:
        one = first.post(f"{PREFIX}/random").json()
        two = second.post(f"{PREFIX}/random").json()
        assert one["id"] != two["id"] and one["status"] == two["status"] == "waiting"
    finally:
        cancel_search(first, second)


def test_random_search_can_be_cancelled_and_not_joined_by_code():
    sign, general = register("sign"), register("general")
    try:
        searching = sign.post(f"{PREFIX}/random").json()
        # a random search has no code, and even a guessed one cannot be joined
        assert general.post(f"{PREFIX}/join", json={"code": "AAAAAA"}).status_code == 404
        assert sign.post(f"{PREFIX}/random").status_code == 409  # already searching
        assert sign.post(f"{PREFIX}/{searching['id']}/leave").json()["status"] == "ended"
        assert general.post(f"{PREFIX}/random").json()["status"] == "waiting"  # nobody left to match
    finally:
        cancel_search(sign, general)


def test_simultaneous_random_searches_end_up_together():
    from concurrent.futures import ThreadPoolExecutor

    for _ in range(3):
        sign, general = register("sign"), register("general")
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda client: client.post(f"{PREFIX}/random").json(), (sign, general)))
            current = [client.get(f"{PREFIX}/current").json() for client in (sign, general)]
            assert current[0]["id"] == current[1]["id"] and current[0]["status"] == "active", (results, current)
        finally:
            cancel_search(sign, general)


def test_random_requires_login():
    with make_client() as anonymous:
        assert anonymous.post(f"{PREFIX}/random").status_code == 401
