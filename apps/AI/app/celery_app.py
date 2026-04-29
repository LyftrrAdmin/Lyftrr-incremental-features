"""Celery application — broker/backend from env (see apps/AI/.env.example)."""

from __future__ import annotations

from celery import Celery

from .config import get_settings


def _broker_url() -> str:
    s = get_settings()
    b = (s.celery_broker_url or s.redis_url or "redis://localhost:6379/0").strip()
    return b or "redis://localhost:6379/0"


def _result_backend_url() -> str:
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
