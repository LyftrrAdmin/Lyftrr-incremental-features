import logging
import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import close_pool, get_pool
from .services.rag_job_store import close_store_redis
from .middleware.correlation import CorrelationContextMiddleware
from .middleware.request_logging import RequestLoggingMiddleware
from .routers import (
    health,
    internal_baseline,
    internal_pulse,
    internal_taxonomy,
    internal_trajectory,
    trajectories,
)


def _configure_app_logging() -> None:
    """Wire ``app.*`` loggers to stderr.

    Uvicorn attaches handlers only to ``uvicorn.*``; ``app.*`` INFO records would otherwise
    disappear (root often has no INFO handler). Application logs then show next to uvicorn lines.

    The level comes from ``Settings.log_level`` (env ``LOG_LEVEL``, default INFO) so DEBUG
    diagnostics -- grounding cache hits, fuzzy-title level resolution -- are reachable in a
    live environment without a code change. An unrecognised value falls back to INFO rather
    than raising: a typo in an env var must not stop the service booting.
    """
    log = logging.getLogger("app")
    if log.handlers:
        return
    level = logging.getLevelName(str(get_settings().log_level or "INFO").strip().upper())
    log.setLevel(level if isinstance(level, int) else logging.INFO)
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(
        logging.Formatter("%(levelname)s [%(name)s] %(message)s"),
    )
    log.addHandler(handler)


_configure_app_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    pool = await get_pool()
    from .llm.tracing import bootstrap_llm_tracing
    from .services.skills.loader import load_skills
    from .services.taxonomy.loader import load_taxonomy
    from .services.taxonomy.role_level_skills_loader import load_role_level_skills

    bootstrap_llm_tracing(chat_provider_name=get_settings().llm_chat_provider)

    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_skills(conn)
        await load_role_level_skills(conn)
    yield
    await close_store_redis()
    await close_pool()


app = FastAPI(title="Lyftrr AI API", lifespan=lifespan)

_settings = get_settings()
_origins = [o.strip() for o in _settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins if _origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RequestLoggingMiddleware)
app.add_middleware(CorrelationContextMiddleware)

app.include_router(health.router)
app.include_router(internal_baseline.router)
app.include_router(internal_pulse.router)
app.include_router(internal_taxonomy.router)
app.include_router(internal_trajectory.router)
app.include_router(trajectories.router)
