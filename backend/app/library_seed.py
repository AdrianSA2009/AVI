"""First contents of the gesture library: the classes the models know. Sample counts start at 0."""

from sqlalchemy.dialects.postgresql import insert

from app.db import Gesture, session_scope

LETTERS = list("ABCDEFGHIKLMNOPQRSTUVWXY")  # static alphabet, J and Z need motion and are not included
AFFIXES = ["-an", "ber-", "me-"]
WORDS = [
    "Adik", "Adon", "Adu", "Aduk", "Aktif", "Aku", "Bapak", "Bau", "Beras", "Buru", "Burung", "Busuk", "Cium",
    "Dongkrak", "Dorong", "Gembira", "Gembrot", "Gula", "Guling", "Gunting", "Hai", "Ibadah", "Ibu", "Jongkok",
    "Kamar", "Kami", "Kamu", "Kerja", "Kertas", "Ketuk", "Laki-Laki", "Lalai", "Lari", "Makan", "Minggu", "Mobil",
    "Mogok", "Pabrik", "Padi", "Pikul", "Pintu", "Sangat", "Sibuk", "Tanah", "Tanam", "Tiap", "Tidur",
]  # the 47 words of the SIBINet classifier


def seed_rows() -> list[dict[str, str]]:
    return (
        [{"label": label, "category": "huruf"} for label in LETTERS]
        + [{"label": label, "category": "kata"} for label in WORDS]
        + [{"label": label, "category": "imbuhan"} for label in AFFIXES]
    )


async def seed_library() -> int:
    """Insert what is missing and leave everything else alone, so it is safe to run at every start."""
    async with session_scope() as session:
        result = await session.execute(
            insert(Gesture).values(seed_rows()).on_conflict_do_nothing(constraint="gestures_label_category_key")
        )
        await session.commit()
    return result.rowcount or 0
