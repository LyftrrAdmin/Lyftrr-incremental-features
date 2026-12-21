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
    # Level of the `app.*` logger tree, applied by logging_setup.configure_app_logging
    # (called from both app.main and app.celery_app).
    # A declared field, not an ad-hoc os.environ read: Settings uses
    # extra="ignore", so an undeclared LOG_LEVEL in .env would be swallowed
    # silently and the setting would never take effect. Set LOG_LEVEL=DEBUG to
    # reach the cache-hit / fuzzy-title diagnostics, which are DEBUG by design.
    log_level: str = "INFO"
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
    # Most OpenAI-compatible hosts (vLLM, LM Studio, OpenRouter, Together) use
    # "{base}/v1/chat/completions" and need no override. A provider whose
    # base URL already ends right before "/chat/completions" (e.g. Google
    # AI Studio's "https://generativelanguage.googleapis.com/v1beta/openai")
    # is auto-detected; set this only for anything else unusual.
    openai_compatible_chat_path: Optional[str] = None
    # Fallback behind a non-Vertex primary (LLM_CHAT_PROVIDER=openai_compatible).
    # "vertex" = once the primary is rate-limited or unavailable after its own
    # retries, the same call goes to Vertex Gemini (GEMINI_CHAT_MODEL, then
    # GEMINI_FALLBACK_CHAT_MODEL). Empty = no fallback (previous behaviour).
    # Requires the Vertex settings (GOOGLE_CLOUD_PROJECT/LOCATION + credentials).
    llm_chat_fallback_provider: str = Field(
        default="", validation_alias="LLM_CHAT_FALLBACK_PROVIDER"
    )
    # Service-account JSON for Vertex / ADC — optional if using gcloud application-default login
    google_application_credentials: Optional[str] = Field(
        default=None,
        validation_alias="GOOGLE_APPLICATION_CREDENTIALS",
    )
    # Vertex AI Gemini — LLM_CHAT_PROVIDER=vertex + GOOGLE_CLOUD_PROJECT + GOOGLE_CLOUD_LOCATION
    google_cloud_project: str = ""
    # "global" is the global endpoint, not a region: Gemini 3.8 Flash is served
    # only from it (404 on asia-south1 / us-central1). The same location is
    # used for embeddings — text-embedding-004 is available on global too.
    google_cloud_location: str = "global"
    # Primary chat model. On persistent rate limiting (after exhausting the
    # retry budget below) requests fall back to gemini_fallback_chat_model.
    # Set the fallback equal to the primary (or blank) to disable fallback.
    gemini_chat_model: str = "gemini-3.8-flash"
    gemini_fallback_chat_model: str = "gemini-3.5-flash"
    # GCP-recommended truncated exponential backoff for Vertex Gemini calls —
    # see llm/retry.py. Applies per-model (primary and fallback each get
    # their own retry budget before FallbackChatProvider switches models).
    llm_retry_max_attempts: int = Field(default=5, validation_alias="LLM_RETRY_MAX_ATTEMPTS")
    llm_retry_initial_delay_s: float = Field(default=1.0, validation_alias="LLM_RETRY_INITIAL_DELAY_S")
    llm_retry_max_delay_s: float = Field(default=32.0, validation_alias="LLM_RETRY_MAX_DELAY_S")
    llm_retry_multiplier: float = Field(default=2.0, validation_alias="LLM_RETRY_MULTIPLIER")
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
    # Movement filter: how many taxonomy ordinals a catalog trajectory's target
    # may sit ABOVE the Riser's stated target before it stops being the same
    # ask. 1 allows the "one rung further" neighbour (Marketing Manager ->
    # Senior Marketing Manager); it rejects Marketing Manager -> CMO.
    #
    # COUPLED TO ``trajectory_identity_overshoot_step`` /
    # ``trajectory_identity_min_carded``: this bound is what guarantees no
    # carded candidate falls below the identity floor. Raising it without
    # lowering the step lets a candidate through that the identity leg scores
    # as a bad match. Enforced by test_bff_three_leg_score.py.
    trajectory_max_target_overshoot_levels: int = Field(
        default=1,
        validation_alias="TRAJECTORY_MAX_TARGET_OVERSHOOT_LEVELS",
    )
    # Ranking penalty per ordinal of overshoot inside the allowed window.
    #
    # RETIRED FROM THE PRIMARY PATH. The identity leg
    # (bff_trajectory_catalog.score_trajectory_identity) charges for overshoot
    # directly off the taxonomy, so this penalty now applies ONLY inside the
    # unresolved-level WRatio fallback, where no seniority comparison is
    # available to the identity leg. Leaving it on both paths would charge for
    # the same overshoot twice.
    trajectory_overshoot_penalty_per_level: float = Field(
        default=12.0,
        validation_alias="TRAJECTORY_OVERSHOOT_PENALTY_PER_LEVEL",
    )
    # --- Three-leg match score (identity / readiness / fit) -------------------
    #
    # Replaces trajectory_dual_fit_role_weight / trajectory_dual_fit_skill_weight
    # (0.7 / 0.3). Those are removed rather than left in place: two sets of
    # weights over overlapping legs is how the two-leg and three-leg paths would
    # silently disagree about the same candidate.
    #
    # combined = (wi*identity + wr*readiness) / sum(weights present).
    # A leg that is None drops out and the rest renormalise: an absent leg is
    # absence of evidence, never evidence of a poor fit.
    #
    # Identity leads because it is the only leg that answers "is this the
    # transition I asked for?", and it is computed from the taxonomy rather
    # than from job-title string distance, so it can actually reach a low value.
    #
    # THE FIT LEG IS NOT BLENDED, and there is deliberately no
    # ``trajectory_fit_weight``. Fit measures suitability WITHIN an identity;
    # averaging it across candidates that hold DIFFERENT identities drags them
    # together, because fit is near-flat across the candidate set while identity
    # separates it. Measured on the live harness (see
    # docs/trajectory-match-score-spec.md §2.4): at weight 0.2 the
    # manager/head separation was 25.5 points, at weight 0 it was 30.6. Fit is
    # applied as a WITHIN-TIER ordering signal instead -- see
    # bff_trajectory_catalog._merged_sort_key.
    trajectory_identity_weight: float = Field(
        default=0.5,
        validation_alias="TRAJECTORY_IDENTITY_WEIGHT",
    )
    trajectory_readiness_weight: float = Field(
        default=0.3,
        validation_alias="TRAJECTORY_READINESS_WEIGHT",
    )
    # Identity leg constants.
    #
    # COUPLED TO ``trajectory_max_target_overshoot_levels``. The movement
    # filter admits at most N rungs of overshoot; one rung costs
    # ``trajectory_identity_overshoot_step``. So the lowest identity a CARDED
    # candidate can hold is 100 - N*step, and that must stay at or above
    # ``trajectory_identity_min_carded`` -- a shortlisted near-match must not
    # read as a bad match, and nothing reading as a bad match should have been
    # shortlisted. test_bff_three_leg_score.py asserts the invariant directly;
    # raising the overshoot window without lowering the floor turns it red.
    #
    # DELIBERATELY UNCHANGED by the 1-8 seniority re-base. This step and
    # ``trajectory_identity_min_carded`` are calibrated against
    # ``trajectory_max_target_overshoot_levels`` (1), not against the width of
    # the band: however many rungs the scale has, only ONE of overshoot ever
    # reaches a card, and 100 - 1*35 = 65 is exactly the floor. Widening the
    # band changes nothing here. The undershoot step below is the one that had
    # to move, because undershoot has no such window.
    trajectory_identity_overshoot_step: float = Field(
        default=35.0,
        validation_alias="TRAJECTORY_IDENTITY_OVERSHOOT_STEP",
    )
    # CALIBRATED TO THE GLOBAL 1-8 SENIORITY BAND (1 entry, 2 mid, 3 senior,
    # 4 staff/lead, 5 principal/sr-mgr, 6 director, 7 VP, 8 C-level), which
    # 1cb7930 / a4b80f4 re-based ``seniority_rank`` onto. The old 25 was chosen
    # when the range was a track-local 1-4: on the 8-band it made an
    # Engineering Manager (4) against a CTO ask (8) cost 4*25 = 100 and score
    # ZERO, so the product displayed the very role its own reality check had
    # just recommended as a 0% match.
    #
    # 10 is bounded from ABOVE by ``trajectory_identity_wrong_track_score``:
    # the widest undershoot the band admits is 7 rungs (entry vs C-level) and
    # even that candidate is on the ladder the Riser asked about, so it must
    # outrank a role on a different track -- 100 - 7*10 = 30 > 20. It is
    # bounded from BELOW by having to stay meaningfully separating: EM vs CTO
    # reads 60, Senior SWE (3) vs Principal (5) and Staff (4) vs Director (6)
    # both read 80. Stopping short stays a partial answer, ordered beneath the
    # ask, never mistaken for a non-answer.
    #
    # Unlike the overshoot step this is NOT coupled to
    # ``trajectory_max_target_overshoot_levels``: undershoot is deliberately
    # unbounded by the movement filters (``filter_horizontal`` bounds overshoot
    # only), so this step alone has to carry the whole distance.
    trajectory_identity_undershoot_step: float = Field(
        default=10.0,
        validation_alias="TRAJECTORY_IDENTITY_UNDERSHOOT_STEP",
    )
    trajectory_identity_wrong_track_score: float = Field(
        default=20.0,
        validation_alias="TRAJECTORY_IDENTITY_WRONG_TRACK_SCORE",
    )
    trajectory_identity_start_above_penalty: float = Field(
        default=20.0,
        validation_alias="TRAJECTORY_IDENTITY_START_ABOVE_PENALTY",
    )
    trajectory_identity_start_offtrack_penalty: float = Field(
        default=15.0,
        validation_alias="TRAJECTORY_IDENTITY_START_OFFTRACK_PENALTY",
    )
    # Floor for any candidate that survives the movement filter. See the
    # coupling note on trajectory_identity_overshoot_step above.
    trajectory_identity_min_carded: float = Field(
        default=65.0,
        validation_alias="TRAJECTORY_IDENTITY_MIN_CARDED",
    )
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
    # Realism is decided by the LLM, with the three thresholds above demoted to
    # a failure floor (see docs/realism-llm-decision-spec.md and
    # services/aspiration_realism_llm.py). On by default because the
    # deterministic scorer gets Sec 1.2 backwards -- two unresolvable roles
    # score ~46 and never fire -- and because the path already degrades to that
    # scorer on any LLM error. Turning it OFF is the rollback.
    aspiration_realism_llm_enabled: bool = Field(
        default=True,
        validation_alias="ASPIRATION_REALISM_LLM_ENABLED",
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
    exa_api_key: Optional[str] = Field(default=None, validation_alias="EXA_API_KEY")
    # Trajectory reflexion agent (Actor -> Evaluator -> bounded retry): checks
    # a generated trajectory against explicit rules (target relatedness,
    # single target-domain nearest goal, related "similar" options) before
    # it's returned, using a parallel web-search tool to ground the check.
    # Defaults OFF, same caution as trajectory_bff_grounded_salary_enabled
    # above -- the interactive generate-paths path is latency-sensitive
    # (see that flag's comment), so this only turns on once verified.
    trajectory_reflexion_enabled: bool = False
    trajectory_reflexion_search_provider: str = "exa"
    trajectory_reflexion_max_retries: int = 1
    # BARS baseline anchor cache (Redis)
    bars_anchor_cache_ttl_seconds: int = 2_592_000
    bars_taxonomy_version: str = "v1"
    bars_rephrase_enabled: bool = False
    # Milestone skill derivation + activity tagging (TI-BE-04/05)
    trajectory_derivation_enabled: bool = True
    # Milestone action-row authoring (details + gain per action). Off by
    # default: environments opt in via TRAJECTORY_ACTION_AUTHORING_ENABLED.
    trajectory_action_authoring_enabled: bool = False
    # Action-row authoring for stages a Riser adds through Edit Roadmap. Off by
    # default: environments opt in via TRAJECTORY_REFINE_ACTION_AUTHORING_ENABLED
    # on BOTH lyftrr-ai and lyftrr-ai-celery. Declared here and not only in
    # .env because Settings uses extra="ignore" -- an undeclared key is dropped
    # in silence and the feature runs on its default, which is how two flags
    # have already shipped dead in every environment.
    trajectory_refine_action_authoring_enabled: bool = False
    # Wall-clock ceiling for the whole refine authoring pass. It is additive
    # work -- a milestone that does not finish in time keeps the actions the
    # model already wrote for it -- so the safe failure is to stop, not to make
    # a Riser watch a preview dialog for three minutes. Measured locally at
    # 39-145s unbounded, against a guardrail of +8s.
    trajectory_refine_authoring_budget_seconds: float = 30.0
    derivation_taxonomy_version: str = "v1"
    derivation_cache_ttl_seconds: int = 2_592_000
    # Stage-detail split: stages 1..N get full LLM derivation; stages > N are
    # light (deterministic, zero LLM calls). Large value = all detailed (rollback).
    trajectory_detailed_stage_count: int = 2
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
    # A skill may only serve as EVIDENCE OF WHICH LEVEL someone is at if it
    # actually narrows the field. Expressed as the maximum share of levels a
    # skill may appear in and still count: at 0.34, a skill in more than a third
    # of levels is treated as background vocabulary, not a signal.
    #
    # Measured on the live taxonomy (21 levels with expectations):
    # stakeholder_mgmt 13/21, team_leadership 9/21, communication 9/21 — none of
    # which tell you anything about WHICH role — against python 3/21 and
    # system_design 4/21, which do. Note importance is no guide here:
    # stakeholder_mgmt and communication are both declared "core".
    #
    # Set to 1.0 to disable the gate (any overlap counts, the old behaviour).
    role_resolution_min_skill_discrimination: float = 0.34
    # Ambiguous-resolution adjudication. The deterministic tiers keep deciding;
    # the LLM is asked only when they cannot separate the top candidates, and
    # then only to pick from the shortlist they produced.
    role_resolution_adjudicate_enabled: bool = True
    # Raw-score gap below which the top two are treated as indistinguishable.
    # Measured: Group Product Manager separates director from pm by 1.76 with
    # vp_product 3.00 behind, while Product Manager wins by 66.14.
    role_resolution_adjudicate_margin: float = 5.0
    role_resolution_adjudicate_max_candidates: int = 5
    # Cross-track ambiguity gets a WIDER window than within-track. Choosing the
    # wrong track sends the whole page into the wrong professional domain;
    # choosing the wrong rung within the right track is a smaller, recoverable
    # error. 10.0 is not a new number -- it mirrors _CROSS_TRACK_MARGIN_DEFAULT
    # in role_resolution.py, which already prices a cross-track override at
    # about what the function prior grants.
    role_resolution_adjudicate_cross_track_margin: float = 10.0
    # Wall-clock ceiling on the WHOLE adjudication step (both legs, run
    # concurrently) in resolve_profile_roles_adjudicated. This runs on the
    # generate-paths path (/internal/trajectory/generate-paths, called from
    # trajectory-job-processor.ts), which is a BullMQ background worker whose
    # fetch deadline is TRAJECTORY_JOB_DEADLINE_MS (180_000ms) minus
    # AI_FETCH_DEADLINE_MARGIN_MS (5_000ms) = ~175s -- NOT the backend's 20s
    # abort on /internal/taxonomy/resolve-profile-roles (onboarding role
    # resolution), which is a different endpoint entirely. A measured cold
    # adjudication of "Group Product Manager" takes ~8.3s; 30s leaves generous
    # headroom for schema-reflection retries while still bounding a hung
    # provider. On timeout both legs floor to their deterministic pick,
    # exactly like a per-leg provider failure.
    role_resolution_adjudicate_timeout_seconds: float = 30.0
    # Web grounding for a target role is fetched by BOTH the realism decider and
    # the reflexion judge, with the same queries on the same canonical title.
    # Redis rather than a table -- the opposite of aspiration_realism_verdict
    # (018) and for the opposite reason: a verdict is a judgement about a stable
    # shape and must never flip on refresh, while snippets are web content that
    # goes stale. The TTL is the point.
    grounding_cache_enabled: bool = True
    # Floored at 60s in grounding_cache.py's _through_redis; setting this to 0
    # to disable caching silently becomes 60s caching instead -- use
    # grounding_cache_enabled to actually disable the cache.
    grounding_cache_ttl_seconds: int = 604800  # 7 days
    # How much a cross-track skill match must beat the in-track hint by to be
    # accepted (percentage points) — falls back to role_resolution.py's own
    # _CROSS_TRACK_MARGIN_DEFAULT (10.0) when unset.
    role_resolution_cross_track_margin: Optional[float] = Field(
        default=None, validation_alias="ROLE_RESOLUTION_CROSS_TRACK_MARGIN"
    )
    # Minimum skill-match score (0-100) accepted when there is no in-track
    # hint to compare against — falls back to role_resolution.py's own
    # _UNHINTED_MIN_SCORE_DEFAULT (55.0) when unset.
    role_resolution_unhinted_min_score: Optional[float] = Field(
        default=None, validation_alias="ROLE_RESOLUTION_UNHINTED_MIN_SCORE"
    )
    # Fuzzy (non-skill) title-matching thresholds — fall back to
    # role_resolution.py's own _FUZZY_MIN_RATIO_DEFAULT (90.0) and
    # _FUZZY_TRACK_MARGIN_DEFAULT (5.0) when unset.
    role_resolution_fuzzy_min_ratio: Optional[float] = Field(
        default=None, validation_alias="ROLE_RESOLUTION_FUZZY_MIN_RATIO"
    )
    role_resolution_fuzzy_track_margin: Optional[float] = Field(
        default=None, validation_alias="ROLE_RESOLUTION_FUZZY_TRACK_MARGIN"
    )
    # Bonus applied when a candidate level's function matches the profile's
    # stated professional_function (percentage points) — falls back to
    # role_resolution.py's own _FUNCTION_PRIOR_BONUS_DEFAULT (10.0) when unset.
    role_resolution_function_prior_bonus: Optional[float] = Field(
        default=None, validation_alias="ROLE_RESOLUTION_FUNCTION_PRIOR_BONUS"
    )
    # Role synthesis (LLM-generated role levels for unresolved titles) — off
    # by default pending explicit product config; caps apply once enabled.
    role_synthesis_enabled: bool = Field(default=False, validation_alias="ROLE_SYNTHESIS_ENABLED")
    # Separate gate for synthesizing the TARGET-role leg specifically (see
    # internal_taxonomy.py's resolve_profile_roles_route) — off by default,
    # same as role_synthesis_enabled, pending explicit product config.
    role_synthesis_target_enabled: bool = Field(
        default=False, validation_alias="ROLE_SYNTHESIS_TARGET_ENABLED"
    )
    role_synthesis_max_per_day: int = Field(default=50, validation_alias="ROLE_SYNTHESIS_MAX_PER_DAY")
    role_synthesis_max_per_user_per_day: int = Field(
        default=3, validation_alias="ROLE_SYNTHESIS_MAX_PER_USER_PER_DAY"
    )
    # Target-leg synthesis has its own kill switch (different blast radius from
    # the current leg — see internal_taxonomy.resolve_profile_roles_route).
    role_synthesis_target_enabled: bool = Field(
        default=False, validation_alias="ROLE_SYNTHESIS_TARGET_ENABLED"
    )
    # Wall-clock bound for one synthesis stage; the backend's HTTP timeout
    # (20 s) must stay above this or completed synthesis work gets discarded.
    role_synthesis_timeout_seconds: float = Field(
        default=12.0, validation_alias="ROLE_SYNTHESIS_TIMEOUT_SECONDS"
    )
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
