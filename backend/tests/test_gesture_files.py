"""Unit tests for upload sanitising. They need no running API: python -m pytest backend/tests/test_gesture_files.py"""

import io
import sys
from pathlib import Path

import pytest

pytest.importorskip("PIL")
pytest.importorskip("pydantic_settings")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from PIL import Image  # noqa: E402

from app import gesture_files  # noqa: E402
from app.gesture_files import InvalidImage, clean_image  # noqa: E402


def encode(image: Image.Image, fmt: str, **kwargs) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, format=fmt, **kwargs)
    return buffer.getvalue()


def test_png_with_alpha_becomes_plain_jpeg():
    cleaned = clean_image(encode(Image.new("RGBA", (64, 48), (10, 20, 30, 128)), "PNG"))
    with Image.open(io.BytesIO(cleaned)) as image:
        assert image.format == "JPEG" and image.mode == "RGB" and image.size == (64, 48)


def test_exif_metadata_is_removed():
    source = Image.new("RGB", (40, 40), (200, 100, 50))
    exif = Image.Exif()
    exif[0x010F] = "KameraRahasia"  # Make
    exif[0x8825] = {1: "N", 2: (1.0, 2.0, 3.0)}  # GPS block
    data = encode(source, "JPEG", exif=exif)
    assert b"KameraRahasia" in data
    cleaned = clean_image(data)
    assert b"KameraRahasia" not in cleaned
    with Image.open(io.BytesIO(cleaned)) as image:
        assert len(image.getexif()) == 0


def test_large_photo_is_downscaled():
    cleaned = clean_image(encode(Image.new("RGB", (3200, 2400), (1, 2, 3)), "PNG"))
    with Image.open(io.BytesIO(cleaned)) as image:
        assert max(image.size) == gesture_files.MAX_SIDE


def test_payload_appended_after_the_image_is_dropped():
    data = encode(Image.new("RGB", (30, 30)), "JPEG") + b"<script>alert(1)</script>"
    assert b"<script>" not in clean_image(data)


@pytest.mark.parametrize(
    "data",
    [b"", b"bukan gambar sama sekali", b"GIF89a" + b"\x00" * 40, b"%PDF-1.4 " + b"x" * 100, b"\x89PNG\r\n\x1a\n" + b"\x00" * 20],
)
def test_non_images_and_broken_files_are_refused(data):
    with pytest.raises(InvalidImage):
        clean_image(data)


def test_gif_is_refused_even_when_valid():
    with pytest.raises(InvalidImage, match="JPEG, PNG, atau WebP"):
        clean_image(encode(Image.new("RGB", (10, 10)), "GIF"))


def test_oversized_upload_is_refused():
    with pytest.raises(InvalidImage, match="5 MB"):
        clean_image(b"\xff\xd8" + b"0" * (gesture_files.MAX_UPLOAD_BYTES + 1))


def test_pixel_bomb_is_refused_before_decoding():
    bomb = encode(Image.new("1", (20000, 20000)), "PNG")  # tiny file, 400 million pixels
    assert len(bomb) < gesture_files.MAX_UPLOAD_BYTES
    with pytest.raises(InvalidImage):
        clean_image(bomb)


def test_pixel_limit_is_restored_after_use():
    before = Image.MAX_IMAGE_PIXELS
    with pytest.raises(InvalidImage):
        clean_image(b"x")
    assert Image.MAX_IMAGE_PIXELS == before


@pytest.mark.parametrize("name", ["../etc/passwd", "a/b.jpg", "x.jpg", "0" * 32 + ".png", "0" * 32 + ".jpg\n", ""])
def test_only_generated_names_resolve_to_a_path(name):
    with pytest.raises(ValueError):
        gesture_files.path_for("submissions", name)


def test_save_read_delete_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setattr(gesture_files, "get_settings", lambda: type("S", (), {"upload_dir": str(tmp_path)})())
    name = gesture_files.save("submissions", b"abc")
    assert (tmp_path / "submissions" / name).read_bytes() == b"abc" and gesture_files.read("submissions", name) == b"abc"
    gesture_files.delete("submissions", name)
    gesture_files.delete("submissions", name)  # deleting twice is fine
    assert not (tmp_path / "submissions" / name).exists()
    with pytest.raises(ValueError):
        gesture_files.path_for("bogus", name)
