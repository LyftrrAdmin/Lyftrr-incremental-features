"""Shared ``app.*`` logging configuration.

Extracted out of ``app/main.py`` so both entry points that run in production --
the FastAPI process (``app.main``) and the Celery worker (``app.celery_app``,
started separately via ``celery -A app.celery_app worker`` and never imports
``app.main``) -- apply the same ``LOG_LEVEL`` setting. Before this module
existed, ``_configure_app_logging`` lived only in ``app/main.py``, so
``LOG_LEVEL`` set on ``lyftrr-ai-celery`` (per CLAUDE.md hard rule 4 and
``.env.example``) did nothing: the worker process never called it.

Kept import-light on purpose -- only ``logging``, ``sys`` and ``.config`` --
so importing it from the worker does not drag in FastAPI app construction
(routers, DB pool, lifespan) as a side effect.
"""

from __future__ import annotations

import logging
import sys

from .config import get_settings


def configure_app_logging() -> None:
    """Wire ``app.*`` loggers to stderr.

    Uvicorn attaches handlers only to ``uvicorn.*``; ``app.*`` INFO records would otherwise
    disappear (root often has no INFO handler). Application logs then show next to uvicorn lines.
    Celery's worker sets up its own handlers on the root/``celery.*`` loggers, so ``app.*``
    needs the same explicit wiring there too.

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
