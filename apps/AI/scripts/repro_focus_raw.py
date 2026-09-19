"""Reproduce the curate-focus JSON failure against real Vertex Gemini.

Sends the exact system+user prompt curate_focus_actions_llm_first sends, then
shows: (1) the raw model text, (2) what the current parser does with it,
(3) what the shared fence-stripping helper would have extracted.

Run from apps/AI:  python scripts/repro_focus_raw.py
"""

import asyncio
import json
import os
import sys
from pathlib import Path

os.environ["LLM_TRACING_ENABLED"] = "false"

APP_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_ROOT))

from app.config import get_settings  # noqa: E402

settings = get_settings()
print(f"provider={settings.llm_chat_provider} model={settings.gemini_chat_model}")

from app.llm.factory import get_chat_provider  # noqa: E402
from app.services.json_extract import extract_json_object  # noqa: E402
from app.services.trajectory_focus_llm import (  # noqa: E402
    _FOCUS_SYSTEM,
    _build_focus_prompt,
    _make_parser,
)
from app.services.bff_trajectory_catalog import ProfileFields  # noqa: E402

# Candidates shaped exactly like build_focus_candidates() output.
CANDIDATES = [
    {"id": "s2-m1-a1", "stageNumber": 2, "stageName": "Lead Beyond Your Team",
     "action": "Lead a cross-team technical initiative end to end"},
    {"id": "s2-m1-a2", "stageNumber": 2, "stageName": "Lead Beyond Your Team",
     "action": "Write and circulate a design doc for a system touching 3+ teams"},
    {"id": "s2-m2-a1", "stageNumber": 2, "stageName": "Lead Beyond Your Team",
     "action": "Mentor two engineers through their first production launches"},
    {"id": "s2-m2-a2", "stageNumber": 2, "stageName": "Lead Beyond Your Team",
     "action": "Run architecture reviews for your org for one quarter"},
    {"id": "s3-m1-a1", "stageNumber": 3, "stageName": "Operate at Staff Scope",
     "action": "Define the technical strategy for a product area"},
    {"id": "s3-m1-a2", "stageNumber": 3, "stageName": "Operate at Staff Scope",
     "action": "Drive one org-wide engineering standard to adoption"},
]

PROFILE = ProfileFields(
    current_role="Senior Software Engineer",
    target_role="Staff Engineer",
    industry="Technology",
)


async def main() -> None:
    chat = get_chat_provider()
    messages = [
        {"role": "system", "content": _FOCUS_SYSTEM},
        {"role": "user", "content": _build_focus_prompt(CANDIDATES, profile=PROFILE, pace=None)},
    ]
    text = await chat.complete(messages, temperature=0.25)

    print("\n===== RAW MODEL RESPONSE (verbatim) =====")
    print(text)
    print("===== END RAW =====")
    print(f"\nfirst 20 chars, repr: {text[:20]!r}")

    print("\n--- current parser (json.loads on raw text) ---")
    parser = _make_parser(CANDIDATES)
    ok, _value, errors = parser(text)
    print(f"ok={ok} errors={errors}")

    print("\n--- shared extract_json_object (fence-stripping) ---")
    try:
        obj = extract_json_object(text)
        print("parsed OK:")
        print(json.dumps(obj, indent=2)[:1200])
        ok2, value2, errors2 = parser(json.dumps(obj))
        print(f"\nfull validation on extracted JSON: ok={ok2} errors={errors2}")
        if ok2:
            print(json.dumps(value2, indent=2))
    except ValueError as e:
        print(f"failed too: {e}")


asyncio.run(main())
