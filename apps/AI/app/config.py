import os
from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Directory containing this package's parent — i.e. apps/AI/ (not cwd-dependent).
_AI_APP_ROOT = Path(__file__).resolve().parent.parent


_DOCKER_ADC_MOUNT = Path("/run/secrets/google-credentials.json")


def _apply_google_application_credentials_path(creds: str) -> None:
    """Resolve relative paths against apps/AI so cwd does not affect ADC lookup."""
    p = Path(creds.strip())
    if not p.is_absolute():
        p = (_AI_APP_ROOT / p).resolve()
    # Docker Compose mounts GCP JSON here (see infra/docker-compose.yml); ./secrets/… maps to /app/secrets/.
    if not p.is_file() and _DOCKER_ADC_MOUNT.is_file():
        p = _DOCKER_ADC_MOUNT
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = str(p)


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
    llm_embedding_provider: str = "vertex"
    openai_api_key: Optional[str] = None
    google_api_key: Optional[str] = None
    # Local Ollama — from Docker AI container use http://host.docker.internal:11434 (see infra compose).
    ollama_base_url: Optional[str] = "http://127.0.0.1:11434"
    ollama_chat_model: str = "llama3.2"
    # Remote vLLM / OpenAI-compatible — env: OPENAI_COMPATIBLE_BASE_URL, OPENAI_COMPATIBLE_MODEL
    openai_compatible_base_url: str = ""
    openai_compatible_model: str = ""
    openai_compatible_api_key: Optional[str] = None
    # Optional: override the chat-completions path appended to the base URL.
    # Most OpenAI-compatible hosts (vLLM, LM Studio, Groq, OpenRouter) use
    # "{base}/v1/chat/completions" and need no override. A provider whose
    # base URL already ends right before "/chat/completions" (e.g. Google
    # AI Studio's "https://generativelanguage.googleapis.com/v1beta/openai")
    # is auto-detected; set this only for anything else unusual.
    openai_compatible_chat_path: Optional[str] = None
    # Groq API key for the internal model-picker's "oss-120b" choice
    # (openai/gpt-oss-120b via Groq's OpenAI-compatible endpoint). Only
    # read when that model is explicitly selected — see llm/model_registry.py.
    groq_api_key: Optional[str] = None
    # Service-account JSON for Vertex / ADC — optional if using gcloud application-default login
    google_application_credentials: Optional[str] = Field(
        default=None,
        validation_alias="GOOGLE_APPLICATION_CREDENTIALS",
    )
    # Vertex AI Gemini — LLM_CHAT_PROVIDER=vertex + GOOGLE_CLOUD_PROJECT + GOOGLE_CLOUD_LOCATION
    google_cloud_project: str = ""
    google_cloud_location: str = "us-central1"
    gemini_chat_model: str = "gemini-2.5-flash"
    # Vertex text embeddings — must match DB / index dimension (text-embedding-004 default 768).
    gemini_embedding_model: str = "text-embedding-004"
    gemini_embedding_dimension: int = 768
    gemini_embedding_output_dimensionality: Optional[int] = None
    # tiktoken encoding name for JSON vs TOON metrics on /trajectories/rag (o200k_base ≈ GPT-4o family)
    rag_token_metric_encoding: str = "o200k_base"
    # HTTP request logging — comma-separated path prefixes/paths for lighter logs (still logs line, skips body dump)
    request_log_skip_paths: str = ""
    request_log_max_body_chars: int = 65536
    # Search: max rows pulled from SQL before rapidfuzz rerank (lower = faster, tighter recall).
    search_candidate_cap: int = 120
    # RAG: skip tiktoken JSON vs TOON stats (saves ~2× tokenization per /rag request).
    rag_toon_token_stats: bool = False
    # RAG: if best retrieval rank is below this (0–100), discard hits and generate (same as empty).
    # Default 0 = only generate when retrieval returns no rows. Set e.g. 40 to also replace weak matches.
    trajectory_rag_min_rank: float = 0.0
    # RAG background jobs: Redis (job state) + Celery broker. Defaults suit local dev; Docker uses redis service host.
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = ""
    celery_result_backend: str = ""
    # TTL for each job key in Redis (refreshed on every update).
    rag_job_ttl_seconds: int = 604800
    lyftrr_internal_api_key: str = Field(
        default="",
        validation_alias="LYFTRR_INTERNAL_API_KEY",
    )
    # Role taxonomy: postgres (when role_* tables populated) or json file fallback.
    taxonomy_source: str = "postgres"
    taxonomy_json_path: str = ""
    # Skills catalog: postgres (shared skills table) or json file fallback.
    skills_source: str = "postgres"
    skills_json_path: str = ""
    # Hybrid retrieval: reciprocal rank fusion constant (default 60).
    retrieval_rrf_k: int = 60
    # BFF path cards: minimum retrieval rank before LLM fallback (0 = disabled).
    trajectory_bff_min_rank: float = 40.0
    # BFF path cards: minimum profile-fit score (0–100) before LLM fallback (0 = disabled).
    trajectory_bff_min_profile_fit: float = 60.0
    # BFF: LLM fallback when target_role does not resolve in role taxonomy.
    trajectory_bff_fallback_on_unknown_target: bool = True
    # BFF: call LLM to generate catalog row when retrieval is empty/weak.
    trajectory_bff_llm_fallback: bool = True
    # Aspiration realism (Gap 4/13) — product-configurable thresholds for generate-paths.
    aspiration_realism_trigger_score: float = Field(
        default=40.0,
        validation_alias="ASPIRATION_REALISM_TRIGGER_SCORE",
    )
    aspiration_realism_max_levels_per_year: float = Field(
        default=1.0,
        validation_alias="ASPIRATION_REALISM_MAX_LEVELS_PER_YEAR",
    )
    aspiration_realism_domain_switch_min_years: float = Field(
        default=3.0,
        validation_alias="ASPIRATION_REALISM_DOMAIN_SWITCH_MIN_YEARS",
    )
    # SPLADE sparse retrieval (requires pgvector sparsevec + torch at runtime).
    splade_enabled: bool = False
    splade_model: str = "naver/splade-cocondenser-ensembledistil"
    splade_top_k: int = 256
    splade_rrf_weight: float = 1.0
    dense_rrf_weight: float = 1.0
    lexical_rrf_weight: float = 1.0
    # Web search — duckduckgo (default) or self-hosted searxng
    web_search_enabled: bool = True
    web_search_provider: str = "duckduckgo"
    searxng_base_url: Optional[str] = Field(default=None, validation_alias="SEARXNG_BASE_URL")
    # BARS baseline anchor cache (Redis)
    bars_anchor_cache_ttl_seconds: int = 2_592_000
    bars_taxonomy_version: str = "v1"
    bars_rephrase_enabled: bool = False
    # Milestone skill derivation + activity tagging (TI-BE-04/05)
    trajectory_derivation_enabled: bool = True
    # LLM authoring of milestone action rows. Off by default and a kill switch
    # by design: off behaves exactly as the deterministic split does, not as
    # the pre-split behaviour did, so turning it off is safe at any time.
    trajectory_action_authoring_enabled: bool = False
    derivation_taxonomy_version: str = "v1"
    derivation_cache_ttl_seconds: int = 2_592_000
    # Grounded salary extraction for LLM catalog fallback
    trajectory_grounded_salary_enabled: bool = True
    # Interactive BFF generate-paths: skip web-search grounding by default.
    # Sequential DuckDuckGo + extra LLM extract is the main 80s tail.
    trajectory_bff_grounded_salary_enabled: bool = False
    # Skill-based role resolution (S1): disambiguate titles via role_level_skills
    role_resolution_use_skills: bool = True
    role_level_skills_source: str = "postgres"
    role_level_skills_json_path: str = ""
    role_resolution_skill_min_score: float = 35.0
    # Phase-1 resolver tiers. Kill switches by design: raising
    # role_resolution_fuzzy_min_ratio above 100 disables the fuzzy tier, and
    # raising role_resolution_unhinted_min_score above 100 disables resolution
    # of titles that hint no track. See tests/reports/role_resolution_sweep.json.
    role_resolution_fuzzy_min_ratio: float = 90.0
    role_resolution_fuzzy_track_margin: float = 5.0
    role_resolution_function_prior_bonus: float = 10.0
    role_resolution_cross_track_margin: float = 10.0
    role_resolution_unhinted_min_score: float = 55.0
    # Phase-2 LLM role synthesis. Off by default, everywhere: with
    # role_synthesis_enabled false no LLM call can happen no matter what a caller
    # asks for, which makes the kill switch an env change rather than a redeploy.
    # Both this and the per-request allow_synthesis flag must be true for a
    # single call to be made.
    role_synthesis_enabled: bool = False
    # 12.0, not the 8.0 the plan guessed before anything had been measured.
    # tests/reports/role_synthesis_eval.json records p50 7.2 s and p95 10.1 s
    # against vertex/gemini-2.5-flash, so an 8 s bound would abandon roughly half
    # of all syntheses -- including ones whose transaction had already committed.
    # 12.0 sits above the measured p95 and inside the backend's own 15 s fetch
    # timeout (role-resolution.service.ts). The spec's "< 8 s p95" is a *quality*
    # target for the model and is currently unmet; this is the operational bound,
    # and setting it below the measured latency guarantees failures rather than
    # enforcing the target.
    role_synthesis_timeout_seconds: float = 12.0
    # Abuse and cost bounds, both counted from role_level_synthesis and both
    # evaluated before the provider is touched. The per-user number is a guess
    # pending real data, not a measurement.
    role_synthesis_max_per_user_per_day: int = 3
    role_synthesis_max_per_day: int = 200
    # Written to role_level_synthesis.prompt_version. Bumping it does not
    # re-synthesize existing rows -- they are stable by design.
    role_synthesis_prompt_version: str = "v1"
    # Phase-3 target-leg synthesis. A separate switch from role_synthesis_enabled
    # on purpose: the two legs have different blast radii. Synthesizing an
    # aspirational *target* title writes a level nobody holds, so it is the half
    # of the feature worth being able to stop without also stopping the current-
    # leg synthesis that phase 2 shipped. With this false no target LLM call can
    # happen no matter what a caller asks for, and the result -- when it is true
    # -- reaches only ResolveProfileRolesResponse.questionnaire_target. It never
    # reaches `target`, because the trajectory scores the user's goal against
    # that field.
    role_synthesis_target_enabled: bool = False
    # Schema reflection: extra regenerations after first failed validation (BARS-style).
    llm_max_schema_reflect: int = Field(default=2, validation_alias="LLM_MAX_SCHEMA_REFLECT")
    # LLM observability (Langfuse + optional Vertex/GenAI OTEL). Off unless explicitly enabled.
    llm_tracing_enabled: bool = Field(default=False, validation_alias="LLM_TRACING_ENABLED")
    langfuse_public_key: str = Field(default="", validation_alias="LANGFUSE_PUBLIC_KEY")
    langfuse_secret_key: str = Field(default="", validation_alias="LANGFUSE_SECRET_KEY")
    langfuse_base_url: str = Field(
        default="https://cloud.langfuse.com",
        validation_alias="LANGFUSE_BASE_URL",
    )

    @model_validator(mode="after")
    def _embedding_dimension_alignment(self):
        """Stored vector length must be one value: output_dimensionality or model dimension.

        When ``GEMINI_EMBEDDING_OUTPUT_DIMENSIONALITY`` is set, it must equal
        ``GEMINI_EMBEDDING_DIMENSION`` so providers, mocks, and ``vector(N)`` stay aligned.
        """
        od = self.gemini_embedding_output_dimensionality
        if od is not None and int(od) != int(self.gemini_embedding_dimension):
            raise ValueError(
                "GEMINI_EMBEDDING_DIMENSION must equal GEMINI_EMBEDDING_OUTPUT_DIMENSIONALITY "
                "when output dimensionality is set (single product-wide embedding width)."
            )
        return self


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    creds = (s.google_application_credentials or "").strip()
    if creds:
        _apply_google_application_credentials_path(creds)
    return s


def effective_embedding_dimension(settings: Optional[Settings] = None) -> int:
    """Stored / model output vector length (``vector(N)`` and embedding providers).

    When ``GEMINI_EMBEDDING_OUTPUT_DIMENSIONALITY`` is set, validation requires
    ``GEMINI_EMBEDDING_DIMENSION`` to match it, so this is always ``gemini_embedding_dimension``.
    """
    s = settings if settings is not None else get_settings()
    return int(s.gemini_embedding_dimension)
