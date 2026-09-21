"""Celery application — broker/backend from env (see apps/AI/.env.example)."""

from __future__ import annotations

import os

from celery import Celery

from .config import get_settings
from .logging_setup import configure_app_logging

configure_app_logging()


def _broker_url() -> str:
    # Prefer process env (Docker Compose `environment:`) over apps/AI/.env so `redis` hostname wins.
    for key in ("CELERY_BROKER_URL", "REDIS_URL"):
        raw = (os.environ.get(key) or "").strip()
        if raw:
            return raw
    s = get_settings()
    b = (s.celery_broker_url or s.redis_url or "redis://localhost:6379/0").strip()
    return b or "redis://localhost:6379/0"


def _result_backend_url() -> str:
    raw = (os.environ.get("CELERY_RESULT_BACKEND") or "").strip()
    if raw:
        return raw
    s = get_settings()
    explicit = (s.celery_result_backend or "").strip()
    if explicit:
        return explicit
    b = _broker_url()
    if b.endswith("/0"):
        return b[:-1] + "1"
    return f"{b.rstrip('/')}/1"


celery_app = Celery(
    "lyftrr_ai",
    broker=_broker_url(),
    backend=_result_backend_url(),
    include=["app.tasks.rag_job"],
)

celery_app.conf.update(
    task_ignore_result=True,
    task_acks_late=True,
    broker_connection_retry_on_startup=True,
)
