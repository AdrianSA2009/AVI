import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.admin import router as admin_router
from app.auth import router as auth_router
from app.config import get_settings
from app.conversations import router as conversations_router
from app.gesture_admin import router as gesture_admin_router
from app.gestures import router as gestures_router
from app.library_seed import seed_library
from app.messages import retention_loop
from app.messages import router as messages_router
from app.migrations import upgrade_database
from app.routes import router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    purge = None
    if get_settings().database_url:
        await upgrade_database()
        await seed_library()
        purge = asyncio.create_task(retention_loop())
    yield
    if purge is not None:
        purge.cancel()


app = FastAPI(
    title="SIBI Translator API",
    description="API prototipe translasi dua arah SIBI dan Bahasa Indonesia.",
    version="0.1.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)
app.include_router(router)
app.include_router(auth_router)
app.include_router(conversations_router)
app.include_router(messages_router)
app.include_router(admin_router)
app.include_router(gestures_router)
app.include_router(gesture_admin_router)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
