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
    ollama_base_url: Optional[str] = "http://127.0.0.1:11434"

@lru_cache
def get_settings() -> Settings:
    return Settings()
