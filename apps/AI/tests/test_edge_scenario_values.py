"""Structural guard: every edge-scenario string literal must be a real ``EdgeScenario``.

Background: on 2026-09-21 ``assess_aspiration_realism`` assigned
``edge = "same_role_no_forward_progress"``, a value the ``EdgeScenario`` Literal
does not declare. Nothing caught it until pydantic rejected the response in
production and ``/internal/trajectory/generate-paths`` returned 500.

These tests parse the module and check every string literal that can become an
``edgeScenario`` -- assignments to ``edge`` and the values ``_pick_edge_scenario``
returns -- against ``typing.get_args(EdgeScenario)``. A behavioural test only
covers the paths it exercises; this covers every literal in the file.
"""

from __future__ import annotations

import ast
import io
from typing import get_args

import app.services.aspiration_realism as aspiration_realism
from app.internal_trajectory_schemas import EdgeScenario

VALID = set(get_args(EdgeScenario))


def _module_tree() -> ast.Module:
    # Resolved from __file__ rather than hard-coded, so the test survives a move.
    path = aspiration_realism.__file__
    return ast.parse(io.open(path, encoding="utf-8").read(), filename=path)


def test_all_literal_edge_assignments_are_valid_edge_scenarios() -> None:
    tree = _module_tree()

    assignments = []  # (lineno, value_node)
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            targets = node.targets
            value = node.value
        elif isinstance(node, ast.AnnAssign):
            targets = [node.target]
            value = node.value
        else:
            continue
        if value is None:
            continue
        for target in targets:
            if isinstance(target, ast.Name) and target.id == "edge":
                assignments.append((node.lineno, value))

    # Non-vacuity: a walk that matches nothing would pass while guarding nothing.
    assert assignments, (
        "found no assignments to `edge` in aspiration_realism.py -- the walk is "
        "broken or the variable was renamed; this test is no longer guarding anything"
    )

    offenders = [
        (lineno, value.value)
        for lineno, value in assignments
        if isinstance(value, ast.Constant)
        and isinstance(value.value, str)
        and value.value not in VALID
    ]
    assert not offenders, "\n".join(
        "aspiration_realism.py:%d assigns edge = %r, which is not an EdgeScenario "
        "(valid: %s)" % (lineno, literal, sorted(VALID))
        for lineno, literal in offenders
    )


def test_pick_edge_scenario_returns_only_valid_edge_scenarios() -> None:
    """The other birthplace of an edge value: the picker's own return literals."""
    tree = _module_tree()

    picker = next(
        (
            node
            for node in ast.walk(tree)
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
            and node.name == "_pick_edge_scenario"
        ),
        None,
    )
    assert picker is not None, "_pick_edge_scenario not found -- was it renamed?"

    returns = [
        (node.lineno, node.value.value)
        for node in ast.walk(picker)
        if isinstance(node, ast.Return)
        and isinstance(node.value, ast.Constant)
        and isinstance(node.value.value, str)
    ]
    assert returns, "_pick_edge_scenario returns no string literals -- walk is broken"

    offenders = [(lineno, literal) for lineno, literal in returns if literal not in VALID]
    assert not offenders, "\n".join(
        "aspiration_realism.py:%d returns %r, which is not an EdgeScenario "
        "(valid: %s)" % (lineno, literal, sorted(VALID))
        for lineno, literal in offenders
    )
