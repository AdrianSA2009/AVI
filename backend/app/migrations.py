import asyncio
from pathlib import Path

from alembic import command
from alembic.config import Config

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _config() -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return config


async def upgrade_database() -> None:
    """Apply pending migrations. Alembic's env starts its own event loop, so it runs in a thread."""
    await asyncio.to_thread(command.upgrade, _config(), "head")
