"""Tests for SPLADE sparsevec formatting (no model load in CI)."""

from __future__ import annotations

import os

import pytest

from app.services.splade_embed import format_sparsevec_literal, parse_sparsevec_literal


def test_sparsevec_literal_round_trip() -> None:
    weights = {12: 1.5, 99: 0.25, 30521: 2.0}
    lit = format_sparsevec_literal(weights)
    assert lit.endswith("/30522")
    parsed = parse_sparsevec_literal(lit)
    assert parsed[12] == pytest.approx(1.5)
    assert parsed[99] == pytest.approx(0.25)


@pytest.mark.skipif(os.environ.get("SPLADE_ENABLED", "0") not in ("1", "true"), reason="SPLADE disabled")
def test_encode_document_sparse_smoke() -> None:
    from app.services.splade_embed import encode_document_sparse

    weights = encode_document_sparse("software engineer career path")
    assert isinstance(weights, dict)
