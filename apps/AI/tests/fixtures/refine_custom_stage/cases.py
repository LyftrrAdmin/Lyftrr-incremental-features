"""The eight refine fixtures, as data.

Fixtures 1 and 2 are rebuilt from the two reported screens
(``my_docs/edit-roadmap/imagerrors/T1`` and ``T9``): the same profiles, the same
custom stage names, the same milestone and skill titles the model actually
produced. That is what makes a pass here a fix for what was reported rather
than a fix for a case invented to be fixable.

One module rather than eight JSON files, because both the offline test
(``tests/test_refinement_authoring.py``) and the live eval
(``scripts/eval_refine_custom_stage.py``) import the same objects, and a shared
Python module cannot drift from its loader the way a JSON schema can.

Each case is ``(profile, refinement, current_trajectory, enrich_response,
expectations)``: ``enrich_response`` is what the refine-enrichment LLM returns,
stubbed, so the only non-deterministic step left in a test run is the authoring
call itself.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

# --------------------------------------------------------------------------
# Profiles, verbatim from the two reported runs.
# --------------------------------------------------------------------------

T1_PROFILE: Dict[str, Any] = {
    "current_role": "Principal Engineer",
    "target_role": "Senior Software Engineer",
    "years_experience": 15,
    "industry": "Technology",
    "professional_function": "Engineering",
    "skills": ("architecture", "distributed_systems", "mentoring"),
    "target_timeline": "1_year",
    "movement_type": "exploring",
    "salary_dip_comfort": "comfortable",
    "career_ambition": "Step back to hands-on coding with less org overhead.",
}

T9_PROFILE: Dict[str, Any] = {
    "current_role": "Data Analyst",
    "target_role": "Data Scientist",
    "years_experience": 3,
    "industry": "E-Commerce",
    "professional_function": "Data & Analytics",
    "skills": ("sql", "python", "statistics", "tableau"),
    "target_timeline": "1_year",
    "movement_type": "grow_in_track",
    "salary_dip_comfort": "not_at_all",
    "career_ambition": "Own experimentation and modelling, not just dashboards.",
}

CREATIVE_PROFILE: Dict[str, Any] = {
    "current_role": "Studio Lead",
    "target_role": "Creative Director",
    "years_experience": 8,
    "industry": "Media",
    "professional_function": "Creative",
    "skills": ("vibes", "taste", "moodboarding"),
}

#: The two strings the defect rendered. No authored row may equal either.
PLACEHOLDERS = ("Discuss progress with your manager", "Block focus time weekly")


# --------------------------------------------------------------------------
# Builders
# --------------------------------------------------------------------------


def stage(
    number: int,
    name: str,
    milestones: Optional[List[Dict[str, Any]]] = None,
    skills: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """A roadmap stage as the refine payload carries it.

    A custom stage the Riser just added arrives with empty milestones and
    skills, which is exactly what `_stage_needs_content` keys off.
    """
    return {
        "number": number,
        "name": name,
        "timelineLabel": "6m",
        "milestones": list(milestones or []),
        "skills": [{"name": s} for s in (skills or [])],
    }


def existing(order: int, name: str, desc: str, rationale: str) -> Dict[str, Any]:
    """A milestone that was already on the roadmap before this refine."""
    return {
        "sortOrder": order,
        "name": name,
        "description": desc,
        "rationale": rationale,
        "recommendedActions": list(PLACEHOLDERS),
        "careerValueInr": 400_000,
    }


def authored(name: str, desc: str, rationale: str, actions: List[str]) -> Dict[str, Any]:
    """A milestone as the enrichment LLM returns it, with its own actions."""
    return {
        "name": name,
        "description": desc,
        "rationale": rationale,
        "recommendedActions": actions,
        "careerValueInr": 650_000,
    }


def new_stage(name: str, milestones: List[Dict[str, Any]], skills: List[str]) -> Dict[str, Any]:
    return {
        "stageName": name,
        "milestones": milestones,
        "skills": [{"name": s} for s in skills],
    }


# --------------------------------------------------------------------------
# The eight cases
# --------------------------------------------------------------------------

CASES: List[Dict[str, Any]] = [
    {
        "id": "01-t1-verbatim",
        "description": (
            "T1 verbatim. Principal Engineer stepping back to hands-on; custom "
            "stage Vibe coding appended last. The reported screen."
        ),
        "profile": T1_PROFILE,
        "refinement": {
            "stageOrder": [
                "Hands-On Resharpening & Daily Cadence Rebalancing",
                "Targeted Down-Level Positioning & Execution",
                "Vibe coding",
            ]
        },
        "current": {
            "stages": [
                stage(
                    1,
                    "Hands-On Resharpening & Daily Cadence Rebalancing",
                    [
                        existing(
                            1,
                            "Rebuild a daily coding cadence",
                            "Ship code four days a week for a quarter.",
                            "Sustained hands-on output is the evidence the down-level move needs.",
                        )
                    ],
                    ["System Design", "Python"],
                ),
                stage(
                    2,
                    "Targeted Down-Level Positioning & Execution",
                    [
                        existing(
                            1,
                            "Reframe the resume around delivery",
                            "Rewrite experience in terms of shipped systems, not org size.",
                            "Hiring managers screen for recent delivery, not past scope.",
                        )
                    ],
                    ["Communication"],
                ),
                stage(3, "Vibe coding"),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Vibe coding",
                    [
                        authored(
                            "Master AI-Augmented Workflows and Spec-Driven Scaffolding",
                            "Use spec-first prompting to scaffold and review three non-trivial modules.",
                            "Spec-driven scaffolding is what turns an assistant into repeatable throughput.",
                            [
                                "Write a module spec before prompting",
                                "Review every generated diff line by line",
                            ],
                        ),
                        authored(
                            "Establish Automated Verification and Guardrails for Generated Code",
                            "Stand up test and lint gates that every generated change must pass.",
                            "Generated code without guardrails moves review cost, it does not remove it.",
                            [
                                "Add a test gate to the generation loop",
                                "Track the escape rate of generated defects",
                            ],
                        ),
                    ],
                    [
                        "AI-Augmented Development (Cursor/Windsurf)",
                        "Spec-Driven Prototyping",
                        "Automated Verification & Test Harnesses",
                        "Flow-State Execution",
                    ],
                )
            ]
        },
        "expect": {"authored_stages": ["Vibe coding"], "skip": False},
    },
    {
        "id": "02-t9-verbatim",
        "description": (
            "T9 verbatim. Data Analyst to Data Scientist; custom stage Vibe and "
            "Agentic Coding appended last. The second reported screen, which "
            "rendered byte-identical action text to T1."
        ),
        "profile": T9_PROFILE,
        "refinement": {
            "stageOrder": [
                "Analytical Foundation & SQL Depth",
                "Experimentation & Modelling Ownership",
                "Vibe and Agentic Coding",
            ]
        },
        "current": {
            "stages": [
                stage(
                    1,
                    "Analytical Foundation & SQL Depth",
                    [
                        existing(
                            1,
                            "Own one weekly metrics review",
                            "Run the review and defend the numbers end to end.",
                            "Owning the numbers in public separates an analyst from a reporter.",
                        )
                    ],
                    ["SQL", "Data Analysis"],
                ),
                stage(
                    2,
                    "Experimentation & Modelling Ownership",
                    [
                        existing(
                            1,
                            "Ship one A/B test end to end",
                            "Design, run and read out a test with a pre-registered hypothesis.",
                            "An experiment you called before the data is the credential.",
                        )
                    ],
                    ["Machine Learning"],
                ),
                stage(3, "Vibe and Agentic Coding"),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Vibe and Agentic Coding",
                    [
                        authored(
                            "Build an Autonomous Diagnostic Agent for E-Commerce Metrics",
                            "Ship an agent that reads the metric store and explains a weekly movement.",
                            "An agent that explains a drop is worth more than a dashboard that shows one.",
                            [
                                "Wire the agent to the metric store",
                                "Have it write the weekly movement note",
                            ],
                        ),
                        authored(
                            "Leverage Agentic Coding Workflows to Accelerate ML Delivery",
                            "Move one modelling pipeline onto an agent-assisted build loop.",
                            "Delivery speed converts modelling skill into modelling scope.",
                            [
                                "Move one pipeline onto the agent loop",
                                "Measure the cycle time before and after",
                            ],
                        ),
                    ],
                    [
                        "Agentic Workflows & Tool Calling (LangGraph / CrewAI)",
                        "AI-Assisted Engineering (Cursor / Claude Code)",
                        "Prompt Engineering & Structured Outputs",
                    ],
                )
            ]
        },
        "expect": {"authored_stages": ["Vibe and Agentic Coding"], "skip": False},
    },
    {
        "id": "03-taxonomy-skills",
        "description": "Ladder step 1: the custom stage carries literal taxonomy labels.",
        "profile": T9_PROFILE,
        "refinement": {"stageOrder": ["Analytical Foundation", "Platform Hardening"]},
        "current": {
            "stages": [
                stage(
                    1,
                    "Analytical Foundation",
                    [
                        existing(
                            1,
                            "Own one weekly metrics review",
                            "Run the review end to end.",
                            "Owning the numbers in public is the credential.",
                        )
                    ],
                    ["SQL"],
                ),
                stage(2, "Platform Hardening"),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Platform Hardening",
                    [
                        authored(
                            "Design and document one service boundary",
                            "Write the interface contract and failure modes for one service.",
                            "A written boundary lets a second team build against you.",
                            ["Write the interface contract", "List the failure modes"],
                        )
                    ],
                    ["System Design", "Python"],
                )
            ]
        },
        "expect": {"authored_stages": ["Platform Hardening"], "skip": False},
    },
    {
        "id": "04-compound-skills",
        "description": "Ladder step 2: only compound labels, whose fragments resolve to AWS and GCP.",
        "profile": T1_PROFILE,
        "refinement": {"stageOrder": ["Delivery Cadence", "Cloud Migration"]},
        "current": {
            "stages": [
                stage(
                    1,
                    "Delivery Cadence",
                    [
                        existing(
                            1,
                            "Ship weekly",
                            "Keep a weekly shipping rhythm for a quarter.",
                            "Cadence is the proof of hands-on output.",
                        )
                    ],
                    ["Flow-State Execution"],
                ),
                stage(2, "Cloud Migration"),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Cloud Migration",
                    [
                        authored(
                            "Move one production workload to a managed platform",
                            "Migrate a single service and its data path end to end.",
                            "One completed migration is worth more than a migration plan.",
                            ["Migrate one service", "Cut over its data path"],
                        )
                    ],
                    ["Cloud & Container Platforms (AWS / GCP)"],
                )
            ]
        },
        "expect": {"authored_stages": ["Cloud Migration"], "skip": False},
    },
    {
        "id": "05-unresolvable",
        "description": (
            "Ladder exhausted: stage, siblings and profile all unresolvable. "
            "Authoring must skip rather than key a row on an unrelated skill."
        ),
        "profile": CREATIVE_PROFILE,
        "refinement": {"stageOrder": ["Signature Style", "Vibe coding"]},
        "current": {
            "stages": [
                stage(
                    1,
                    "Signature Style",
                    [
                        existing(
                            1,
                            "Publish one signature piece",
                            "Ship work that reads as yours.",
                            "A signature piece is the portfolio.",
                        )
                    ],
                    ["Moodboarding"],
                ),
                stage(2, "Vibe coding"),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Vibe coding",
                    [
                        authored(
                            "Prototype three interaction sketches",
                            "Build three rough interactive sketches from a single brief.",
                            "Sketches surface the idea faster than a deck does.",
                            ["Build three sketches", "Pick one to take further"],
                        )
                    ],
                    ["Flow-State Execution", "Spec-Driven Prototyping"],
                )
            ]
        },
        "expect": {"authored_stages": ["Vibe coding"], "skip": True},
    },
    {
        "id": "06-free-text-existing-stage",
        "description": "No new stage. Free text adds a milestone to a stage that already has content.",
        "profile": T9_PROFILE,
        "refinement": {
            "freeTextRequest": "I want more hands-on machine learning practice, fewer theory tasks."
        },
        "current": {
            "stages": [
                stage(
                    1,
                    "Experimentation & Modelling Ownership",
                    [
                        existing(
                            1,
                            "Ship one A/B test end to end",
                            "Design, run and read out a test.",
                            "A pre-registered call is the credential.",
                        )
                    ],
                    ["Machine Learning", "Python"],
                )
            ],
            "detailsCache": {"skillGaps": []},
        },
        "enrich_response": {
            "freeTextUpdates": {
                "addMilestones": [
                    {
                        "stageName": "Experimentation & Modelling Ownership",
                        "milestone": authored(
                            "Train and evaluate one model on production data",
                            "Take one model from notebook to a scored offline evaluation.",
                            "An evaluated model is the first artefact a scientist is judged on.",
                            ["Train the baseline model", "Score it against a held-out set"],
                        ),
                    }
                ]
            }
        },
        "expect": {
            "authored_stages": ["Experimentation & Modelling Ownership"],
            "skip": False,
            "free_text": True,
        },
    },
    {
        "id": "07-custom-stage-position-1",
        "description": "Custom stage first, not last. Position must not change authoring.",
        "profile": T1_PROFILE,
        "refinement": {
            "stageOrder": ["Vibe coding", "Targeted Down-Level Positioning & Execution"]
        },
        "current": {
            "stages": [
                stage(1, "Vibe coding"),
                stage(
                    2,
                    "Targeted Down-Level Positioning & Execution",
                    [
                        existing(
                            1,
                            "Reframe the resume around delivery",
                            "Rewrite experience in terms of shipped systems.",
                            "Screens look for recent delivery, not past scope.",
                        )
                    ],
                    ["Communication", "Python"],
                ),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Vibe coding",
                    [
                        authored(
                            "Master AI-Augmented Workflows and Spec-Driven Scaffolding",
                            "Use spec-first prompting to scaffold and review three modules.",
                            "Spec-driven scaffolding turns an assistant into repeatable throughput.",
                            [
                                "Write a module spec before prompting",
                                "Review every generated diff",
                            ],
                        )
                    ],
                    ["AI-Augmented Development (Cursor/Windsurf)", "Spec-Driven Prototyping"],
                )
            ]
        },
        "expect": {"authored_stages": ["Vibe coding"], "skip": False},
    },
    {
        "id": "08-two-new-stages",
        "description": "Two custom stages added in a single refine. Both must be authored.",
        "profile": T9_PROFILE,
        "refinement": {
            "stageOrder": ["Analytical Foundation", "Vibe coding", "Platform Hardening"]
        },
        "current": {
            "stages": [
                stage(
                    1,
                    "Analytical Foundation",
                    [
                        existing(
                            1,
                            "Own one weekly metrics review",
                            "Run the review end to end.",
                            "Owning the numbers in public is the credential.",
                        )
                    ],
                    ["SQL", "Data Analysis"],
                ),
                stage(2, "Vibe coding"),
                stage(3, "Platform Hardening"),
            ],
            "detailsCache": {},
        },
        "enrich_response": {
            "newStageContent": [
                new_stage(
                    "Vibe coding",
                    [
                        authored(
                            "Ship one agent-assisted analysis end to end",
                            "Take one analysis from prompt to reviewed output.",
                            "A reviewed output is the only evidence the loop works.",
                            [
                                "Run the analysis through the agent loop",
                                "Review the output line by line",
                            ],
                        )
                    ],
                    ["AI-Assisted Engineering (Cursor / Claude Code)"],
                ),
                new_stage(
                    "Platform Hardening",
                    [
                        authored(
                            "Design and document one service boundary",
                            "Write the interface contract and failure modes.",
                            "A written boundary lets a second team build against you.",
                            ["Write the interface contract", "List the failure modes"],
                        )
                    ],
                    ["System Design"],
                ),
            ]
        },
        "expect": {"authored_stages": ["Vibe coding", "Platform Hardening"], "skip": False},
    },
]

CASES_BY_ID: Dict[str, Dict[str, Any]] = {c["id"]: c for c in CASES}
