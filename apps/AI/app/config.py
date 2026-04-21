from functools import lru_cache
from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env",),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    # CORS: comma-separated origins, or * in dev
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    # Swappable LLM (not used for Phase 1 search)
    llm_chat_provider: str = "mock"
    llm_embedding_provider: str = "mock"
    openai_api_key: Optional[str] = None
    google_api_key: Optional[str] = None
    # Local Ollama — from Docker AI container use http://host.docker.internal:11434 (see infra compose).
    ollama_base_url: Optional[str] = "http://127.0.0.1:11434"
    ollama_chat_model: str = "llama3.2"
    # Remote vLLM / OpenAI-compatible — env: OPENAI_COMPATIBLE_BASE_URL, OPENAI_COMPATIBLE_MODEL
    openai_compatible_base_url: str = ""
    openai_compatible_model: str = ""
    openai_compatible_api_key: Optional[str] = None
    # Vertex AI Gemini — LLM_CHAT_PROVIDER=vertex + GOOGLE_CLOUD_PROJECT + GOOGLE_CLOUD_LOCATION
    google_cloud_project: str = ""
    google_cloud_location: str = "us-central1"
    gemini_chat_model: str = "gemini-2.5-flash"

@lru_cache
def get_settings() -> Settings:
    return Settings()
