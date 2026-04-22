FROM python:3.12-slim-bookworm

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app

# GCP credentials at runtime only — never bake JSON keys into the image.
# Docker Compose mounts the host file read-only onto /run/secrets/google-credentials.json
# (see infra/docker-compose.yml + infra/.env.example GOOGLE_CREDENTIALS_HOST_FILE).
RUN mkdir -p /run/secrets \
    && chmod 700 /run/secrets \
    && chown root:root /run/secrets

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY scripts ./scripts
COPY sample_trajectories.json ./sample_trajectories.json

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
