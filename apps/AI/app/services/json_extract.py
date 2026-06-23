"""Shared helpers for parsing JSON objects from LLM text."""

from __future__ import annotations

import json
import re
from typing import Any


def extract_json_object(text: str) -> dict[str, Any]:
    s = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", s)
    if fence:
        s = fence.group(1).strip()
    dec = json.JSONDecoder()
    i = 0
    while i < len(s) and s[i] != "{":
        i += 1
    if i >= len(s):
        raise ValueError("no JSON object start")
    obj, _ = dec.raw_decode(s[i:])
    if not isinstance(obj, dict):
        raise ValueError("root must be a JSON object")
    return obj
