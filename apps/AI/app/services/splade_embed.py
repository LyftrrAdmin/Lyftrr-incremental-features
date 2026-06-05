"""SPLADE sparse encoding for learned lexical retrieval (optional, gated by SPLADE_ENABLED)."""

from __future__ import annotations

import logging
from typing import Dict, List, Tuple

from ..config import get_settings

log = logging.getLogger("app.splade_embed")

_MODEL = None
_TOKENIZER = None
_VOCAB_SIZE = 30522


def _lazy_load():
    global _MODEL, _TOKENIZER
    if _MODEL is not None:
        return _MODEL, _TOKENIZER
    try:
        import torch
        from transformers import AutoModelForMaskedLM, AutoTokenizer
    except ImportError as e:
        raise RuntimeError("SPLADE requires torch and transformers") from e
    settings = get_settings()
    name = settings.splade_model
    log.info("loading splade model %s", name)
    _TOKENIZER = AutoTokenizer.from_pretrained(name)
    _MODEL = AutoModelForMaskedLM.from_pretrained(name)
    _MODEL.eval()
    return _MODEL, _TOKENIZER


def _encode_sparse(text: str) -> Dict[int, float]:
    settings = get_settings()
    import torch

    model, tokenizer = _lazy_load()
    inputs = tokenizer(
        text,
        return_tensors="pt",
        truncation=True,
        max_length=512,
    )
    with torch.no_grad():
        logits = model(**inputs).logits
        weights = torch.max(torch.log1p(torch.relu(logits)), dim=1).values.squeeze(0)
    nz = torch.nonzero(weights).squeeze(-1)
    if nz.numel() == 0:
        return {}
    vals = weights[nz].tolist()
    idxs = nz.tolist()
    pairs = sorted(zip(idxs, vals), key=lambda x: -x[1])
    top_k = max(1, int(settings.splade_top_k))
    pairs = pairs[:top_k]
    return {int(i): float(v) for i, v in pairs}


def encode_document_sparse(text: str) -> Dict[int, float]:
    return _encode_sparse(text or " ")


def encode_query_sparse(text: str) -> Dict[int, float]:
    return _encode_sparse(text or " ")


def format_sparsevec_literal(weights: Dict[int, float]) -> str:
    """Format weights for Postgres ``sparsevec`` literal."""
    if not weights:
        return f"{{}}/{_VOCAB_SIZE}"
    parts = [f"{idx}:{val:.6f}" for idx, val in sorted(weights.items())]
    return "{" + ",".join(parts) + f"}}/{_VOCAB_SIZE}"


def parse_sparsevec_literal(literal: str) -> Dict[int, float]:
    """Parse ``{idx:val,...}/N`` sparsevec literal for tests."""
    if not literal or literal.startswith("{}/"):
        return {}
    body, _dim = literal.rsplit("/", 1)
    body = body.strip("{}")
    out: Dict[int, float] = {}
    for pair in body.split(","):
        if not pair.strip():
            continue
        idx_s, val_s = pair.split(":", 1)
        out[int(idx_s)] = float(val_s)
    return out
