"""Content rules R1-R13 for milestone action rows.

Every rejected and accepted string below is taken verbatim from spec
`.claude/specs/milestone_improvements/Phase1/02.action-content-model.md`
section 5.3, so the spec and these tests cannot drift apart. The rejected
strings are themselves the real output from the screenshots in
`my_docs/MilestoneImprovements/imagerrors/`.
"""

from __future__ import annotations

import copy
import json
import pathlib
import re

from app.derivation.validation import (
    BANNED_TOKENS,
    CATEGORY_NOUNS,
    IMPERATIVE_VERBS,
    _NON_VERB_LEADERS,
    _VERBAL_CATEGORY_NOUNS,
    RULE_SEVERITY,
    first_token,
    is_imperative,
    looks_imperative,
    severity_of,
    to_imperative,
    validate_action_rows,
)

#: The 17 leading words the closed lexicon rejected across the four personas
#: behind `my_docs/MilestoneImprovements/imagerrors/`. Every one is a real
#: imperative verb, and together they were 15 of the 19 recorded violations -
#: the measurement that opening R1 exists to answer.
MEASURED_REJECTED_VERBS = (
    "draft", "construct", "generate", "compile", "explore", "navigate",
    "simulate", "refine", "curate", "conduct", "synthesize", "develop",
    "solicit", "gather", "recommend", "oversee", "request",
)

MILESTONE = "Implement performance tests for a critical application module"
DESCRIPTION = "Proves you can find and fix a bottleneck before users feel it"
EVIDENCE = (
    "Performance test reports, identified performance issues, "
    "contributed to their resolution."
)
SOURCE = (
    f"{EVIDENCE} Specialized courses, hands-on projects, working with "
    "performance engineers. JMeter scripting and distributed runs. "
    "Ranked list of findings. Deep Learning."
)

GOOD_ROW: dict[str, object] = {
    "action": "Publish the performance test report",
    "skillKey": "performance_testing",
    "details": [
        "JMeter: scripting and distributed runs",
        "Ranked list of findings",
    ],
    "gain": "Written proof a reviewer can check",
}


def check(rows: list[dict[str, object]], **kwargs: object) -> list[str]:
    """Run the validator in report mode and return the rule IDs that fired."""
    params: dict[str, object] = {
        "milestone_name": MILESTONE,
        "milestone_description": DESCRIPTION,
        "source_text": SOURCE,
        "evidence": EVIDENCE,
        "allowed_skill_keys": {"performance_testing"},
        "report": True,
    }
    params.update(kwargs)
    return [v.rule_id for v in validate_action_rows(rows, **params)]  # type: ignore[arg-type]


def row(**overrides: object) -> dict[str, object]:
    out = copy.deepcopy(GOOD_ROW)
    out.update(overrides)
    return out


# --------------------------------------------------------------------------
# The accepted baseline. If this ever fails, every rejection test below is
# meaningless, so it comes first.
# --------------------------------------------------------------------------


def test_good_row_passes_every_rule() -> None:
    assert check([row()]) == []


# --------------------------------------------------------------------------
# R1 - verb first
# --------------------------------------------------------------------------


def test_r1_rejects_bare_noun_phrase() -> None:
    # The literal first checkbox from the screenshot.
    assert "R1" in check([row(action="Performance test reports")])


def test_r1_accepts_imperative() -> None:
    assert "R1" not in check([row(action="Publish the performance test report")])


def test_r1_accepts_two_word_imperative_phrase() -> None:
    assert is_imperative("Set up a load test harness")
    assert is_imperative("Work alongside a performance engineer")
    assert not is_imperative("Setting up a load test harness")


def test_first_token_is_exposed_for_the_lexicon_histogram() -> None:
    # The eval harness histograms this: many rows failing R1 on the same real
    # verb means the lexicon is wrong, not the rows (spec section 5.3.1).
    assert first_token("Performance test reports") == "performance"
    assert first_token("Orchestrate a load test") == "orchestrate"
    assert "orchestrate" not in IMPERATIVE_VERBS


def test_r1_accepts_every_measured_verb() -> None:
    # The point of the open predicate: these 17 were dropped by the closed
    # lexicon and every one of them is a verb.
    for verb in MEASURED_REJECTED_VERBS:
        action = f"{verb.capitalize()} the load test harness"
        assert "R1" not in check([row(action=action)]), action


def test_r1_still_rejects_the_measured_noun_phrases() -> None:
    # Opening the vocabulary must not open the gate. Each of these is a real
    # first word from the reports, kept out by negative evidence.
    for action in (
        "Rigorously test each module",      # -ly suffix
        "Improving the checkout pipeline",  # -ing suffix
        "Specialized courses",              # GENERIC_MODIFIERS
        "The performance report",           # _ARTICLES
        "Performance test reports",         # _NON_VERB_LEADERS
        "AWS certification path",           # _NON_VERB_LEADERS
    ):
        assert "R1" in check([row(action=action)]), action


def test_the_lexicon_fast_path_runs_before_the_suffix_test() -> None:
    # "apply" is in IMPERATIVE_VERBS and ends in "ly". It is the only such
    # collision in the list, and reordering looks_imperative would silently
    # start failing a measured, legitimate imperative. This is that test.
    assert "apply" in IMPERATIVE_VERBS
    assert "apply".endswith("ly")
    assert looks_imperative("Apply the learnings to your own service")
    assert "R1" not in check([row(action="Apply the learnings to one service")])


def test_opening_r1_does_not_widen_r7() -> None:
    # R7 rejects a sub-point written as an instruction, so it needs the closed
    # predicate. If the measured verbs leaked into is_imperative, every one of
    # them would start failing detail lines instead.
    for verb in MEASURED_REJECTED_VERBS:
        assert not is_imperative(f"{verb} the load test harness"), verb


def test_non_verb_leaders_stay_traceable_to_the_report() -> None:
    # The set is a measurement, not a taste. Every entry but "performance"
    # (which comes from the screenshot string above) must be a leading token
    # the committed baseline actually recorded, so the next person extends it
    # from a report rather than by guessing.
    report = json.loads(
        (pathlib.Path(__file__).parent / "reports"
         / "milestone_actions_b0-today.json").read_text(encoding="utf-8")
    )
    histogram = report["r1_first_token_histogram"]
    assert first_token(EVIDENCE) == "performance"
    for token in _NON_VERB_LEADERS - {"performance"}:
        assert token in histogram, token
    # And the four real verbs among the leaked tokens stay out of it, because
    # admitting them is the benefit being measured.
    assert _NON_VERB_LEADERS.isdisjoint({"do", "offer", "partner", "pull"})


def test_to_imperative_never_doubles_the_verb() -> None:
    # F4. These are the how_to_acquire fragments behind
    # `my_docs/MilestoneImprovements/imagerrors/results/T4/1.png`, where the
    # panel rendered "Complete attend specialized workshops".
    for fragment in (
        "attend specialized workshops",
        "work on diverse projects",
        "self-study advanced software features",
        "work alongside a performance engineer",
    ):
        out = to_imperative(fragment)
        assert out == fragment[0].upper() + fragment[1:], out
        assert not out.lower().startswith("complete "), out


def test_to_imperative_still_prefixes_a_real_noun_phrase() -> None:
    assert to_imperative("specialized courses") == "Complete specialized courses"
    assert to_imperative("project work on modules").startswith("Complete ")


def test_a_category_noun_that_is_also_a_verb_leads_a_row() -> None:
    # "work" is in CATEGORY_NOUNS for R6, and an imperative in first position.
    # "practice" is the precedent: it is in CATEGORY_NOUNS and IMPERATIVE_VERBS
    # at once, and the lexicon fast path already resolves it.
    assert _VERBAL_CATEGORY_NOUNS <= CATEGORY_NOUNS
    assert "practice" in CATEGORY_NOUNS and "practice" in IMPERATIVE_VERBS
    assert "R1" not in check([row(action="Work on diverse projects")])
    # But the measured true rejection stays rejected.
    assert "R1" in check([row(action="Project work on modules")])


# --------------------------------------------------------------------------
# Rule severity (spec Phase2/02.rule-severity-model.md section 5)
# --------------------------------------------------------------------------


def _rule_ids_emitted_by_the_validator() -> set[str]:
    """Every rule id validate_action_rows() can actually return.

    Read out of the source rather than listed here, so a rule added without a
    severity fails this test instead of silently defaulting to harmless.
    """
    import ast

    import app.derivation.validation as validation_module

    tree = ast.parse(pathlib.Path(validation_module.__file__).read_text(encoding="utf-8"))
    target = next(
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.FunctionDef) and node.name == "validate_action_rows"
    )
    return {
        node.value
        for node in ast.walk(target)
        if isinstance(node, ast.Constant)
        and isinstance(node.value, str)
        and re.fullmatch(r"R\d+|SK|P1", node.value)
    }


def test_every_emitted_rule_id_has_an_explicit_severity() -> None:
    emitted = _rule_ids_emitted_by_the_validator()
    assert emitted, "found no rule ids - the parser is looking in the wrong place"
    assert emitted <= set(RULE_SEVERITY), sorted(emitted - set(RULE_SEVERITY))


def test_only_the_two_safety_rules_can_drop_a_row() -> None:
    # The heart of the change: a disliked verb and an invented salary figure
    # used to cost exactly the same thing.
    assert {k for k, v in RULE_SEVERITY.items() if v == "block"} == {"R5", "R11"}
    assert severity_of("R1") == "flag"
    assert set(RULE_SEVERITY.values()) == {"block", "repair", "flag"}


def test_an_unknown_rule_id_degrades_to_flag() -> None:
    assert severity_of("R99") == "flag"
    assert severity_of("") == "flag"


# --------------------------------------------------------------------------
# R2 - one undertaking per row
# --------------------------------------------------------------------------


def test_r2_rejects_the_comma_packed_bundle() -> None:
    # The literal second checkbox from the screenshot.
    packed = "Specialized courses, hands-on projects, working with performance engineers"
    assert "R2" in check([row(action=packed)])


def test_r2_accepts_the_same_content_split_into_rows() -> None:
    rows = [
        row(action="Complete a specialized performance course"),
        row(
            action="Build a hands-on load-testing project",
            details=["Ranked list of findings", "JMeter: distributed runs"],
        ),
        row(
            action="Shadow a performance engineer",
            details=["Ranked list of findings", "JMeter: scripting"],
        ),
    ]
    assert "R2" not in check(rows)


def test_r2_allows_two_verbs_sharing_one_object() -> None:
    # Spec R3's accepted example: one undertaking, not two.
    assert "R2" not in check(
        [row(action="Build and run a load test against one critical module")]
    )


def test_r2_rejects_and_joining_two_phrases() -> None:
    assert "R2" in check(
        [row(action="Publish the report and brief the engineering team")]
    )


# --------------------------------------------------------------------------
# R3 - row length and no terminal period
# --------------------------------------------------------------------------


def test_r3_rejects_a_row_that_would_wrap() -> None:
    long_row = (
        "Publish the performance test report covering every critical module "
        "together with the bottlenecks it uncovered"
    )
    assert len(long_row) > 90
    assert "R3" in check([row(action=long_row)])


def test_r3_rejects_a_terminal_period() -> None:
    assert "R3" in check([row(action="Publish the performance test report.")])


def test_r3_accepts_the_spec_example() -> None:
    assert (
        "R3"
        not in check(
            [row(action="Build and run a load test against one critical module")]
        )
    )


# --------------------------------------------------------------------------
# R4 - no milestone or description echo
# --------------------------------------------------------------------------


def test_r4_rejects_a_row_that_repeats_the_description() -> None:
    assert "R4" in check([row(action=DESCRIPTION)])


def test_r4_rejects_a_row_that_repeats_the_milestone_name() -> None:
    assert "R4" in check([row(action=MILESTONE)])


# --------------------------------------------------------------------------
# R5 - no placeholders
# --------------------------------------------------------------------------


def test_r5_rejects_others_from_the_product_sketch() -> None:
    # Decision D7: banned even though the product owner's own sketch used it.
    assert "R5" in check(
        [row(details=["Python: beginner to advanced", "Others"])]
    )


def test_r5_rejects_job_etc() -> None:
    assert "R5" in check([row(details=["job etc", "Ranked list of findings"])])


def test_r5_covers_action_details_and_gain() -> None:
    assert "R5" in check([row(action="Complete various performance work")])
    assert "R5" in check([row(gain="Credibility and more")])


def test_r5_does_not_fire_on_a_word_that_merely_contains_a_banned_token() -> None:
    # "sketches" contains "etc" as a substring; only whole tokens are banned.
    assert "R5" not in check(
        [row(details=["Design sketches for the harness", "Ranked list of findings"])]
    )
    assert "etc" in BANNED_TOKENS


# --------------------------------------------------------------------------
# R6 - detail lines are specific
# --------------------------------------------------------------------------


def test_r6_rejects_a_bare_category_detail() -> None:
    # The defect that makes the other three matter: names no course.
    assert "R6" in check(
        [row(details=["Specialized courses", "Ranked list of findings"])]
    )


def test_r6_accepts_a_named_detail() -> None:
    assert "R6" not in check(
        [
            row(
                details=[
                    "JMeter: scripting and distributed runs",
                    "Ranked list of findings",
                ]
            )
        ]
    )


def test_r6_rejects_an_overlong_detail() -> None:
    assert "R6" in check([row(details=["x" * 121, "Ranked list of findings"])])


# --------------------------------------------------------------------------
# R7 - detail lines are scope, not tasks
# --------------------------------------------------------------------------


def test_r7_rejects_a_detail_written_as_an_instruction() -> None:
    assert "R7" in check(
        [row(details=["Run the load test twice", "Ranked list of findings"])]
    )


def test_r7_rejects_a_detail_ending_in_a_period() -> None:
    assert "R7" in check(
        [row(details=["Ranked list of findings.", "JMeter: scripting"])]
    )


def test_r7_accepts_short_noun_phrases() -> None:
    assert "R7" not in check(
        [row(details=["Before and after metrics", "Ranked list of findings"])]
    )


# --------------------------------------------------------------------------
# R8 - detail count
# --------------------------------------------------------------------------


def test_r8_rejects_a_single_detail_line() -> None:
    assert "R8" in check([row(details=["Ranked list of findings"])])


def test_r8_rejects_five_detail_lines() -> None:
    assert "R8" in check(
        [
            row(
                details=[
                    "Ranked list of findings",
                    "Before and after metrics",
                    "JMeter: scripting",
                    "JMeter: distributed runs",
                    "Bottleneck notes",
                ]
            )
        ]
    )


def test_r8_rejects_repeated_detail_lines() -> None:
    assert "R8" in check(
        [row(details=["Ranked list of findings", "ranked list of findings"])]
    )


# --------------------------------------------------------------------------
# R9 / R10 - the gain line
# --------------------------------------------------------------------------


def test_r9_rejects_a_row_with_no_gain() -> None:
    assert "R9" in check([row(gain="")])


def test_r10_rejects_a_gain_that_restates_the_row() -> None:
    assert "R10" in check(
        [
            row(
                action="Complete a specialized performance course",
                gain="You will have completed the specialised courses",
            )
        ]
    )


def test_r10_accepts_a_real_payoff() -> None:
    assert "R10" not in check(
        [
            row(
                action="Complete a specialized performance course",
                gain="The base knowledge every later step leans on",
            )
        ]
    )


# --------------------------------------------------------------------------
# R11 - grounding. The rule that stops this feature lying to someone making a
# career decision, so it gets the most tests.
# --------------------------------------------------------------------------


def test_r11_rejects_an_invented_vendor_and_a_price() -> None:
    violations = check(
        [
            row(
                details=[
                    "Coursera Deep Learning Specialization, Rs 4,000/month",
                    "Ranked list of findings",
                ]
            )
        ]
    )
    assert "R11" in violations


def test_r11_accepts_a_grounded_term() -> None:
    # "Deep Learning" appears in the source text, so it is allowed.
    assert "R11" not in check(
        [row(details=["Deep Learning", "Ranked list of findings"])]
    )


def test_r11_rejects_the_same_term_when_the_source_does_not_mention_it() -> None:
    assert "R11" in check(
        [row(details=["Deep Learning", "Ranked list of findings"])],
        source_text="Performance testing only",
    )


def test_r11_rejects_a_url() -> None:
    assert "R11" in check([row(gain="See https://example.com for the syllabus")])


def test_r11_rejects_an_invented_deadline() -> None:
    assert "R11" in check([row(action="Publish the report within 3 weeks")])


def test_r11_allows_a_duration_that_is_in_the_source() -> None:
    assert "R11" not in check(
        [row(action="Publish the report within 6 months")],
        source_text=SOURCE + " Typical horizon 6 months.",
    )


# --------------------------------------------------------------------------
# R12 - row uniqueness, and the skill-key contract
# --------------------------------------------------------------------------


def test_r12_rejects_duplicate_rows() -> None:
    assert "R12" in check([row(), row()])


def test_unknown_skill_key_is_reported() -> None:
    assert "SK" in check([row(skillKey="not_a_real_key")])


# --------------------------------------------------------------------------
# R13 - description independence (per-milestone, not per-row)
# --------------------------------------------------------------------------


def test_r13_rejects_a_description_equal_to_the_evidence() -> None:
    # Exactly today's behaviour, and the reason this rule exists.
    violations = check([row()], milestone_description=EVIDENCE)
    assert "R13" in violations


def test_r13_rejects_a_description_that_echoes_a_row() -> None:
    echo = "Publish the performance test report"
    violations = check([row(action=echo)], milestone_description=echo)
    assert "R13" in violations
    assert any(v == "R13" for v in violations)


def test_r13_is_reported_at_milestone_level() -> None:
    found = validate_action_rows(
        [row()],
        milestone_name=MILESTONE,
        milestone_description=EVIDENCE,
        source_text=SOURCE,
        evidence=EVIDENCE,
        report=True,
    )
    assert any(v.rule_id == "R13" and v.row_index == -1 for v in found)


# --------------------------------------------------------------------------
# Gate mode versus report mode. The pipeline needs the first, the harness
# needs the second, and they must be the same function.
# --------------------------------------------------------------------------


def test_gate_mode_stops_at_the_first_violation() -> None:
    broken = row(action="Performance test reports, hands-on projects, others")
    gate = validate_action_rows(
        [broken],
        milestone_name=MILESTONE,
        milestone_description=DESCRIPTION,
        source_text=SOURCE,
        evidence=EVIDENCE,
        report=False,
    )
    full = validate_action_rows(
        [broken],
        milestone_name=MILESTONE,
        milestone_description=DESCRIPTION,
        source_text=SOURCE,
        evidence=EVIDENCE,
        report=True,
    )
    assert len(gate) == 1
    assert len(full) > len(gate)


def test_empty_row_list_is_clean() -> None:
    assert check([]) == []


# --------------------------------------------------------------------------
# R11 versus P1: a hallucinated price is a safety violation, a price copied
# from the catalog is an editorial flag. Without this split the zero-tolerance
# safety gate could never pass, because the committed catalog already carries
# prices inside skills_to_acquire.how_to_acquire.
# --------------------------------------------------------------------------


def test_p1_flags_a_catalog_grounded_price_without_failing_safety() -> None:
    catalog_line = "Read the manager guide (Rs 500-800)"
    fired = check(
        [
            row(
                action="Complete the reading list",
                gain="Context for the next step",
                details=["Rs 500-800 reading budget", "Ranked list of findings"],
            )
        ],
        source_text=f"{SOURCE} {catalog_line}",
    )
    assert "P1" in fired
    assert "R11" not in fired


def test_r11_still_fails_an_invented_price() -> None:
    fired = check(
        [
            row(
                action="Complete the reading list",
                gain="Context for the next step",
                details=["Rs 4,000/month subscription", "Ranked list of findings"],
            )
        ]
    )
    assert "R11" in fired
    assert "P1" not in fired


# --------------------------------------------------------------------------
# R10 - outcome-shaped, not benefit-shaped (spec F7)
# --------------------------------------------------------------------------


def test_r10_rejects_a_benefit_the_reader_cannot_check() -> None:
    # The panel labels this line "Outcome:", so it has to be something someone
    # could say happened or did not. These two cannot be.
    for gain in (
        "A clear understanding of what each mentee needs",
        "Improved design quality",
        "Greater confidence in your own judgement",
    ):
        assert "R10" in check([row(gain=gain)]), gain


def test_r10_accepts_an_outcome_that_names_a_thing() -> None:
    for gain in (
        "A written development plan per mentee, reviewed monthly",
        "A ranked list of the three slowest calls, signed off by the lead",
    ):
        assert "R10" not in check([row(gain=gain)]), gain


def test_r10_does_not_reject_a_measurable_result_for_its_first_word() -> None:
    # "Improved" opens a benefit phrase, but a number or a named artefact
    # makes the line checkable, and then the wording is fine.
    for gain in (
        "Improved p95 latency on the checkout path, measured before and after",
        "Better test coverage on the payment module",
    ):
        assert "R10" not in check([row(gain=gain)]), gain


def test_r10_stays_flag_tier() -> None:
    # A benefit-shaped outcome line is weak, not unsafe. It must cost a review,
    # never the row - the row is still work worth doing.
    assert severity_of("R10") == "flag"
