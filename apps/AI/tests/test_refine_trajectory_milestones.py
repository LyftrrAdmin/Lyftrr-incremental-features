from app.services.bff_trajectory_catalog import refine_trajectory_milestones


def test_refine_reorders_stages_by_stage_order() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Growth",
                "timelineLabel": "6m",
                "milestones": [],
                "skills": [],
            },
            {
                "number": 2,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [],
                "skills": [],
            },
        ],
        "detailsCache": {},
    }
    out = refine_trajectory_milestones(
        {"stageOrder": ["Foundation", "Growth"]},
        current,
    )
    assert [s["name"] for s in out["stages"]] == ["Foundation", "Growth"]


def test_refine_free_text_adds_this_week_action() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [],
                "skills": [],
            },
        ],
        "detailsCache": {},
    }
    out = refine_trajectory_milestones(
        {"freeTextRequest": "Focus on leadership"},
        current,
    )
    tw = out["detailsCache"].get("thisWeekActions") or []
    assert len(tw) >= 1
    assert "leadership" in tw[0]["action"].lower()
