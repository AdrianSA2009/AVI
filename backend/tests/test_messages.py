"""Integration tests for WebSocket messaging against a running API with its database (docker compose up).

Run from the repository root: python -m pytest backend/tests/test_messages.py
Registers throwaway accounts ending in @uji.example.
"""

import json
import os
import uuid

import httpx
import pytest
from websockets.exceptions import InvalidStatus
from websockets.sync.client import connect

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
WS_URL = BASE_URL.replace("http", "ws", 1)
PASSWORD = "sandi-uji-12345"
CONVERSATIONS = "/api/v1/conversations"
ORIGIN = "http://localhost:3000"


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
        json={"name": role.title(), "email": f"{uuid.uuid4().hex}@uji.example", "password": PASSWORD, "role": role},
    )
    assert response.status_code == 201
    return client


def pair_up():
    sign, general = register("sign"), register("general")
    code = sign.post(CONVERSATIONS).json()
    joined = general.post(f"{CONVERSATIONS}/join", json={"code": code["code"]}).json()
    return sign, general, joined["id"]


def open_socket(client: httpx.Client, conversation_id: int, origin: str | None = ORIGIN):
    cookie = "; ".join(f"{name}={value}" for name, value in client.cookies.items())
    headers = {"Cookie": cookie}
    if origin is not None:
        headers["Origin"] = origin
    return connect(f"{WS_URL}{CONVERSATIONS}/{conversation_id}/ws", additional_headers=headers, open_timeout=10)


def receive(socket, wanted: str) -> dict:
    """Next event of the wanted type; presence events may arrive in between."""
    for _ in range(10):
        event = json.loads(socket.recv(timeout=10))
        if event["type"] == wanted:
            return event
    raise AssertionError(f"tidak ada event {wanted}")


@pytest.fixture
def room():
    sign, general, conversation_id = pair_up()
    yield sign, general, conversation_id
    sign.close()
    general.close()


def test_message_reaches_both_sides_with_source_from_role(room):
    sign, general, cid = room
    with open_socket(sign, cid) as a, open_socket(general, cid) as b:
        assert receive(a, "history")["messages"] == []
        assert len(receive(b, "history")["online"]) == 2

        a.send(json.dumps({"type": "message", "text": "  Halo, apa kabar?  ", "client_id": "c-1"}))
        for socket in (a, b):
            message = receive(socket, "message")["message"]
            assert message["text"] == "Halo, apa kabar?"
            assert message["source"] == "sign"
            assert message["client_id"] == "c-1"

        b.send(json.dumps({"type": "message", "text": "Baik.", "source": "sign"}))  # the client cannot pick the source
        reply = receive(a, "message")["message"]
        assert reply["source"] == "voice" and "client_id" not in reply
        assert reply["sender_id"] != message["sender_id"]


def test_history_after_reconnect_and_rest(room):
    sign, general, cid = room
    with open_socket(sign, cid) as a:
        receive(a, "history")
        for index in range(3):
            a.send(json.dumps({"type": "message", "text": f"pesan {index}"}))
            receive(a, "message")
    with open_socket(general, cid) as b:
        history = receive(b, "history")["messages"]
    assert [item["text"] for item in history] == ["pesan 0", "pesan 1", "pesan 2"]
    rest = general.get(f"{CONVERSATIONS}/{cid}/messages", params={"limit": 2}).json()["messages"]
    assert [item["text"] for item in rest] == ["pesan 1", "pesan 2"]
    assert sign.get(f"{CONVERSATIONS}/{cid}/messages").status_code == 200
    assert register("sign").get(f"{CONVERSATIONS}/{cid}/messages").status_code == 404


def test_presence_events(room):
    sign, general, cid = room
    with open_socket(sign, cid) as a:
        assert receive(a, "history")["online"] != []
        with open_socket(general, cid) as b:
            receive(b, "history")
            assert receive(a, "presence")["online"] is True
        assert receive(a, "presence")["online"] is False


@pytest.mark.parametrize(
    "frame, code",
    [
        (json.dumps({"type": "message", "text": "   "}), "invalid"),
        (json.dumps({"type": "message"}), "invalid"),
        (json.dumps({"type": "message", "text": 5}), "invalid"),
        (json.dumps({"type": "lainnya"}), "invalid"),
        ("bukan json", "invalid"),
        (json.dumps({"type": "message", "text": "x" * 501}), "too_long"),
        ("x" * 3000, "too_long"),
    ],
)
def test_bad_frames_are_rejected_without_closing(room, frame, code):
    sign, _, cid = room
    with open_socket(sign, cid) as a:
        receive(a, "history")
        a.send(frame)
        assert receive(a, "error")["code"] == code
        a.send(json.dumps({"type": "ping"}))
        receive(a, "pong")  # still usable


def test_rate_limit(room):
    sign, _, cid = room
    with open_socket(sign, cid) as a:
        receive(a, "history")
        for _ in range(25):
            a.send(json.dumps({"type": "message", "text": "cepat"}))
        codes = []
        for _ in range(45):
            try:
                event = json.loads(a.recv(timeout=3))
            except TimeoutError:
                break
            if event["type"] == "error":
                codes.append(event["code"])
        assert "rate_limited" in codes


def test_handshake_rejections(room):
    sign, _, cid = room
    outsider = register("general")
    cases = [
        (outsider, cid, ORIGIN),  # not a member
        (sign, cid, "http://situs-asing.example"),  # foreign origin
        (sign, cid + 100000, ORIGIN),  # no such conversation
    ]
    for client, conversation_id, origin in cases:
        with pytest.raises(InvalidStatus) as error:
            open_socket(client, conversation_id, origin)
        assert error.value.response.status_code == 403
    with pytest.raises(InvalidStatus):
        connect(f"{WS_URL}{CONVERSATIONS}/{cid}/ws", additional_headers={"Origin": ORIGIN}, open_timeout=10)  # no cookie


def test_waiting_conversation_has_no_socket():
    sign = register("sign")
    created = sign.post(CONVERSATIONS).json()
    with pytest.raises(InvalidStatus):
        open_socket(sign, created["id"])


def test_leave_ends_sockets(room):
    sign, general, cid = room
    with open_socket(sign, cid) as a, open_socket(general, cid) as b:
        receive(a, "history")
        receive(b, "history")
        assert general.post(f"{CONVERSATIONS}/{cid}/leave").status_code == 200
        assert receive(a, "ended")["type"] == "ended"
        assert receive(b, "ended")["type"] == "ended"
    with pytest.raises(InvalidStatus):  # an ended conversation accepts no new socket
        open_socket(sign, cid)
