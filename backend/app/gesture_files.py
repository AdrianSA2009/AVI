"""Storing gesture photos. The upload is never trusted: it is decoded, re-encoded and renamed.

Re-encoding through Pillow drops EXIF (including GPS) and anything hidden after the image data.
"""

import io
import re
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import get_settings

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_SOURCE_PIXELS = 4096 * 4096  # larger sources are refused before they are decoded
MAX_SIDE = 1600
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
STORED_TYPE = "image/jpeg"
KINDS = ("submissions", "library")
_NAME = re.compile(r"^[0-9a-f]{32}\.jpg$")


class InvalidImage(ValueError):
    """The upload cannot be stored; the message is meant for the user."""


def clean_image(data: bytes) -> bytes:
    """Decode an upload and return a fresh, metadata-free JPEG."""
    if not data:
        raise InvalidImage("Berkas kosong.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise InvalidImage("Ukuran foto maksimal 5 MB.")
    # Checked while opening: Pillow raises DecompressionBombError past twice this limit.
    previous, Image.MAX_IMAGE_PIXELS = Image.MAX_IMAGE_PIXELS, MAX_SOURCE_PIXELS
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in ALLOWED_FORMATS:
                raise InvalidImage("Gunakan foto JPEG, PNG, atau WebP.")
            if image.width * image.height > MAX_SOURCE_PIXELS:
                raise InvalidImage("Resolusi foto terlalu besar (maksimal 4096 x 4096).")
            image.load()
            image = ImageOps.exif_transpose(image)  # keep the orientation, then drop the metadata
            if image.mode != "RGB":
                image = image.convert("RGB")
            image.thumbnail((MAX_SIDE, MAX_SIDE))
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=88, optimize=True)
            return output.getvalue()
    except InvalidImage:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError) as error:
        raise InvalidImage("Berkas bukan foto yang valid.") from error
    finally:
        Image.MAX_IMAGE_PIXELS = previous


def _directory(kind: str) -> Path:
    if kind not in KINDS:
        raise ValueError("kind tidak dikenal")
    path = Path(get_settings().upload_dir) / kind
    path.mkdir(parents=True, exist_ok=True)
    return path


def path_for(kind: str, file_name: str) -> Path:
    """Only names this module generated resolve to a path, so no input can climb out of the folder."""
    if not _NAME.fullmatch(file_name):
        raise ValueError("nama berkas tidak valid")
    return _directory(kind) / file_name


def save(kind: str, data: bytes) -> str:
    file_name = f"{uuid.uuid4().hex}.jpg"
    path_for(kind, file_name).write_bytes(data)
    return file_name


def read(kind: str, file_name: str) -> bytes:
    return path_for(kind, file_name).read_bytes()


def delete(kind: str, file_name: str) -> None:
    path_for(kind, file_name).unlink(missing_ok=True)
