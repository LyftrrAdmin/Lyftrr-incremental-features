FROM python:3.12-slim-bookworm

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app

# psql — run infra/sql migrations on container start (see docker-entrypoint.sh).
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# GCP credentials at runtime only — never bake JSON keys into the image.
# Docker Compose mounts the host file read-only onto /run/secrets/google-credentials.json
# (see infra/docker-compose.yml + infra/.env.example GOOGLE_CREDENTIALS_HOST_FILE).
RUN mkdir -p /run/secrets \
    && chmod 700 /run/secrets \
    && chown root:root /run/secrets

# Build context must be the repo root (see infra/docker-compose.yml).
COPY apps/AI/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY apps/AI/app ./app
COPY apps/AI/scripts ./scripts
COPY apps/AI/taxonomy ./taxonomy
COPY apps/AI/sample_trajectories.json ./sample_trajectories.json
COPY infra/sql ./migrations/sql

COPY apps/AI/docker-entrypoint.sh /docker-entrypoint.sh
# Normalize line endings defensively — a CRLF checkout corrupts the shebang.
RUN sed -i 's/\r$//' /docker-entrypoint.sh && chmod +x /docker-entrypoint.sh

EXPOSE 8000
ENTRYPOINT ["/docker-entrypoint.sh"]
# Shell form so Cloud Run's injected $PORT is honored; defaults to 8000 (compose/dev unchanged).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
