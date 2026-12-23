"""Integration tests for gesture submissions and the library against a running API.

Run from the repository root: python -m pytest backend/tests/test_gestures.py
The admin tests need SIBI_ADMIN_EMAIL and SIBI_ADMIN_PASSWORD (admin accounts cannot self-register).
"""

import io
import os
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from PIL import Image

BASE_URL = os.environ.get("SIBI_API_URL", "http://localhost:8000")
API = f"{BASE_URL}/api/v1"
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


def register(role: str = "sign", name: str = "Pengirim Uji") -> httpx.Client:
    client = httpx.Client(base_url=API, timeout=60)
    response = client.post(
        "/auth/register",
        json={"name": name, "email": f"{uuid.uuid4().hex}@uji.example", "password": PASSWORD, "role": role},
    )
    assert response.status_code == 201
    return client


def admin_client() -> httpx.Client:
    client = httpx.Client(base_url=API, timeout=60)
    login = client.post("/auth/login", json={"email": os.environ["SIBI_ADMIN_EMAIL"], "password": os.environ["SIBI_ADMIN_PASSWORD"]})
    assert login.status_code == 200
    return client


def photo(color=(120, 90, 60), fmt="PNG", size=(120, 90)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format=fmt)
    return buffer.getvalue()


def submit(client, meaning="terima kasih", category="kata", consent="true", data=None, name="foto.png", note=""):
    return client.post(
        "/gestures/submissions",
        data={"meaning": meaning, "category": category, "consent": consent, "note": note},
        files={"file": (name, data if data is not None else photo(), "image/png")},
    )


CREATED: list[tuple[str, str]] = []  # gestures made by these tests, removed again at the end


def unique(prefix="uji", category="kata") -> str:
    label = f"{prefix}-{uuid.uuid4().hex[:8]}"
    CREATED.append((label, category))
    return label


@pytest.fixture(scope="module", autouse=True)
def remove_created_gestures():
    yield
    if not CREATED or not os.environ.get("SIBI_ADMIN_EMAIL"):
        return
    admin = admin_client()
    for label, category in CREATED:
        gesture = find_gesture(admin, label, category)
        if gesture:
            admin.delete(f"/admin/gestures/{gesture['id']}")


# --- Sending ---------------------------------------------------------------------------------


def test_only_sign_users_can_submit():
    with httpx.Client(base_url=API, timeout=20) as anonymous:
        assert anonymous.post("/gestures/submissions").status_code == 401
        assert anonymous.get("/gestures/submissions/mine").status_code == 401
    assert submit(register("general")).status_code == 403


def test_submission_is_stored_and_listed_for_the_sender():
    user = register()
    response = submit(user, meaning="  terima kasih  ", note="tangan kanan")
    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "pending" and body["meaning"] == "terima kasih" and body["note"] == "tangan kanan"
    assert "file_name" not in body and body["reject_reason"] is None

    mine = user.get("/gestures/submissions/mine").json()["items"]
    assert [item["id"] for item in mine] == [body["id"]]
    image = user.get(body["image_url"].replace("/gestures", "/gestures", 1))
    assert image.status_code == 200 and image.headers["content-type"] == "image/jpeg"
    assert image.headers["x-content-type-options"] == "nosniff"
    assert Image.open(io.BytesIO(image.content)).format == "JPEG"


def test_consent_and_meaning_are_required():
    user = register()
    assert submit(user, consent="false").status_code == 422
    assert submit(user, meaning="   ").status_code == 422
    assert submit(user, category="kalimat").status_code == 422
    assert user.get("/gestures/submissions/mine").json()["items"] == []


@pytest.mark.parametrize(
    ("data", "status"),
    [(b"ini bukan foto", 422), (b"", 422), (photo(fmt="GIF"), 422), (b"\x89PNG\r\n\x1a\n" + b"0" * 6_000_000, 413)],
    ids=["teks", "kosong", "gif", "terlalu-besar"],
)
def test_bad_uploads_are_refused(data, status):
    user = register()
    assert submit(user, data=data).status_code == status
    assert user.get("/gestures/submissions/mine").json()["items"] == []


def test_a_script_named_as_a_photo_is_refused():
    assert submit(register(), data=b"<script>alert(1)</script>", name="x.png").status_code == 422


def test_other_users_cannot_see_the_photo():
    owner, other = register(), register()
    item = submit(owner).json()
    assert owner.get(item["image_url"]).status_code == 200
    assert other.get(item["image_url"]).status_code == 404
    with httpx.Client(base_url=API, timeout=20) as anonymous:
        assert anonymous.get(item["image_url"]).status_code == 401


def test_pending_submission_can_be_withdrawn_once():
    user = register()
    item = submit(user).json()
    assert user.delete(f"/gestures/submissions/{item['id']}").status_code == 204
    assert user.delete(f"/gestures/submissions/{item['id']}").status_code == 404
    assert user.get(item["image_url"]).status_code == 404
    assert register().delete(f"/gestures/submissions/{item['id']}").status_code == 404


def test_submissions_are_rate_limited_per_hour():
    user = register()
    statuses = [submit(user, meaning=f"kata {number}").status_code for number in range(12)]
    assert statuses[:10] == [201] * 10 and statuses[10:] == [429, 429]


# --- Review ----------------------------------------------------------------------------------


def find_gesture(admin, label, category):
    items = admin.get("/admin/gestures", params={"q": label, "category": category}).json()["items"]
    return next((item for item in items if item["label"] == label), None)


@needs_admin
def test_review_endpoints_are_admin_only():
    user = register()
    for method, path in (("get", "/admin/submissions"), ("get", "/admin/gestures"), ("post", "/admin/submissions/1/approve"), ("get", "/admin/gestures-export.zip")):
        assert getattr(user, method)(path).status_code == 403
    assert user.get("/gestures/media/samples/1").status_code == 403


@needs_admin
def test_approve_creates_the_gesture_and_a_sample():
    admin, user = admin_client(), register(name="Pengirim Setuju")
    label = unique("kata")
    item = submit(user, meaning=label).json()

    queue = admin.get("/admin/submissions", params={"status": "pending", "page_size": 100}).json()
    assert queue["counts"]["pending"] >= 1 and any(entry["id"] == item["id"] and entry["user"] == "Pengirim Setuju" for entry in queue["items"])
    assert admin.get(item["image_url"]).status_code == 200  # admin sees every photo

    approved = admin.post(f"/admin/submissions/{item['id']}/approve", json={})
    assert approved.status_code == 200 and approved.json()["status"] == "approved"
    gesture = find_gesture(admin, label, "kata")
    assert gesture and gesture["sample_count"] == 1
    sample = admin.get(f"/admin/gestures/{gesture['id']}/samples").json()["items"][0]
    assert sample["from_submission"] is True
    assert admin.get(sample["image_url"]).status_code == 200
    assert user.get("/gestures/submissions/mine").json()["items"][0]["status"] == "approved"
    assert user.delete(f"/gestures/submissions/{item['id']}").status_code == 409  # no longer pending


@needs_admin
def test_approve_can_correct_label_and_category_and_reuses_existing_gestures():
    admin, user = admin_client(), register()
    first = submit(user, meaning="salah ketik").json()
    label = unique("benar", "imbuhan")
    assert admin.post(f"/admin/submissions/{first['id']}/approve", json={"label": label, "category": "imbuhan"}).status_code == 200
    gesture = find_gesture(admin, label, "imbuhan")
    assert gesture and gesture["sample_count"] == 1
    second = submit(user, meaning="apa saja").json()
    assert admin.post(f"/admin/submissions/{second['id']}/approve", json={"label": label, "category": "imbuhan"}).status_code == 200
    assert find_gesture(admin, label, "imbuhan")["sample_count"] == 2  # same gesture, one more sample
    assert len(admin.get("/admin/gestures", params={"q": label}).json()["items"]) == 1


@needs_admin
def test_reject_needs_a_reason_and_is_visible_to_the_sender():
    admin, user = admin_client(), register()
    item = submit(user).json()
    assert admin.post(f"/admin/submissions/{item['id']}/reject", json={}).status_code == 422
    assert admin.post(f"/admin/submissions/{item['id']}/reject", json={"reason": "   "}).status_code == 422
    rejected = admin.post(f"/admin/submissions/{item['id']}/reject", json={"reason": "Cahaya terlalu gelap"})
    assert rejected.status_code == 200
    mine = user.get("/gestures/submissions/mine").json()["items"][0]
    assert mine["status"] == "rejected" and mine["reject_reason"] == "Cahaya terlalu gelap"
    assert admin.post(f"/admin/submissions/{item['id']}/approve", json={}).status_code == 409
    assert admin.post(f"/admin/submissions/{item['id']}/reject", json={"reason": "lagi"}).status_code == 409
    assert admin.post("/admin/submissions/999999999/approve", json={}).status_code == 404


@needs_admin
def test_two_admins_approving_at_once_make_one_sample():
    admin, user = admin_client(), register()
    label = unique("serentak")
    item = submit(user, meaning=label).json()
    admins = [admin_client() for _ in range(4)]
    with ThreadPoolExecutor(4) as pool:
        codes = list(pool.map(lambda client: client.post(f"/admin/submissions/{item['id']}/approve", json={}).status_code, admins))
    assert sorted(codes) == [200, 409, 409, 409]
    assert find_gesture(admin, label, "kata")["sample_count"] == 1


# --- Library ---------------------------------------------------------------------------------


@needs_admin
def test_library_starts_with_the_model_classes_and_no_invented_counts():
    admin = admin_client()
    items = admin.get("/admin/gestures").json()["items"]
    by_category = {category: [item for item in items if item["category"] == category] for category in ("huruf", "kata", "imbuhan")}
    assert len(by_category["huruf"]) >= 24 and len(by_category["kata"]) >= 47 and len(by_category["imbuhan"]) >= 3
    assert {"A", "Y"} <= {item["label"] for item in by_category["huruf"]}
    assert {"-an", "ber-", "me-"} <= {item["label"] for item in by_category["imbuhan"]}
    assert all(item["sample_count"] >= 0 for item in items)
    assert [item["label"] for item in admin.get("/admin/gestures", params={"category": "huruf"}).json()["items"]][:2] == ["A", "B"]


@needs_admin
def test_gesture_crud_and_search():
    admin = admin_client()
    label = unique("crud")
    created = admin.post("/admin/gestures", json={"label": label, "category": "kata"})
    assert created.status_code == 201 and created.json()["sample_count"] == 0
    gesture_id = created.json()["id"]
    assert admin.post("/admin/gestures", json={"label": label, "category": "kata"}).status_code == 409
    other = admin.post("/admin/gestures", json={"label": label, "category": "huruf"})  # same label, other category
    assert other.status_code == 201
    CREATED.append((label, "huruf"))
    assert admin.post("/admin/gestures", json={"label": "   ", "category": "kata"}).status_code == 422
    assert admin.post("/admin/gestures", json={"label": "x", "category": "lain"}).status_code == 422

    renamed = unique("baru")
    assert admin.patch(f"/admin/gestures/{gesture_id}", json={"label": renamed}).json()["label"] == renamed
    assert admin.patch(f"/admin/gestures/{gesture_id}", json={"label": "Aku", "category": "kata"}).status_code == 409
    assert [item["id"] for item in admin.get("/admin/gestures", params={"q": renamed[:8].upper()}).json()["items"]] == [gesture_id]
    assert admin.get("/admin/gestures", params={"q": "%"}).json()["items"] == []  # a wildcard is not a wildcard here
    assert admin.delete(f"/admin/gestures/{gesture_id}").status_code == 204
    assert admin.delete(f"/admin/gestures/{gesture_id}").status_code == 404
    assert admin.patch(f"/admin/gestures/{gesture_id}", json={"label": "x"}).status_code == 404


@needs_admin
def test_samples_can_be_added_listed_and_deleted_and_go_with_their_gesture():
    admin = admin_client()
    gesture = admin.post("/admin/gestures", json={"label": unique("sampel"), "category": "kata"}).json()
    path = f"/admin/gestures/{gesture['id']}/samples"
    sample = admin.post(path, files={"file": ("a.png", photo(), "image/png")})
    assert sample.status_code == 201 and sample.json()["from_submission"] is False
    assert admin.post(path, files={"file": ("a.png", b"bukan foto", "image/png")}).status_code == 422
    assert admin.post("/admin/gestures/999999999/samples", files={"file": ("a.png", photo(), "image/png")}).status_code == 404
    assert len(admin.get(path).json()["items"]) == 1
    image_url = sample.json()["image_url"]
    assert admin.get(image_url).status_code == 200
    assert admin.delete(f"{path}/{sample.json()['id']}").status_code == 204
    assert admin.delete(f"{path}/{sample.json()['id']}").status_code == 404
    assert admin.get(image_url).status_code == 404

    kept = admin.post(path, files={"file": ("a.png", photo(), "image/png")}).json()
    assert admin.delete(f"/admin/gestures/{gesture['id']}").status_code == 204
    assert admin.get(kept["image_url"]).status_code == 404  # the sample went with the gesture


@needs_admin
def test_export_zip_groups_samples_by_category_and_label():
    admin = admin_client()
    label = unique("ekspor")
    gesture = admin.post("/admin/gestures", json={"label": label, "category": "kata"}).json()
    sample = admin.post(f"/admin/gestures/{gesture['id']}/samples", files={"file": ("a.png", photo(), "image/png")}).json()
    response = admin.get("/admin/gestures-export.zip")
    assert response.status_code == 200 and response.headers["content-type"] == "application/zip"
    names = zipfile.ZipFile(io.BytesIO(response.content)).namelist()
    assert f"kata/{label}/{sample['id']}.jpg" in names
    admin.delete(f"/admin/gestures/{gesture['id']}")


@needs_admin
def test_admin_actions_appear_in_the_activity_log():
    admin = admin_client()
    label = unique("jejak")
    gesture = admin.post("/admin/gestures", json={"label": label, "category": "kata"}).json()
    admin.delete(f"/admin/gestures/{gesture['id']}")
    items = admin.get("/admin/logs", params={"kind": "admin", "page_size": 20}).json()["items"]
    events = [item["event"] for item in items if item["label"] == label]
    assert events == ["gesture_deleted", "gesture_created"]
    assert {item["user"] for item in items if item["label"] == label} == {"Admin Contoh"}


@pytest.mark.parametrize("method", ["GET", "POST", "PATCH", "DELETE"])
def test_browser_preflight_allows_every_method_the_frontend_uses(method):
    response = httpx.options(
        f"{API}/admin/gestures/1",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": method},
        timeout=20,
    )
    assert response.status_code == 200
    assert method in response.headers["access-control-allow-methods"]
    assert response.headers["access-control-allow-credentials"] == "true"
