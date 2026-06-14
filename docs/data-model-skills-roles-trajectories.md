# Data model: Skills, Roles & Trajectories

**Status:** Design (target state + current state)  
**Last updated:** 2026-05-26  
**Related:** [Architecture improvements](./improvements.md), [Role taxonomy sample](../apps/AI/taxonomy/v1/sample-taxonomy.json)

---

## Summary

Lyftrr uses **three related taxonomies**, not one:

| Layer | Question it answers | Contains |
|-------|-------------------|----------|
| **Skills** | What can the person do? | Competency keys (`python`, `system_design`, …) |
| **Roles** | What job / level / track? | Title, level ordinal, **expected skill keys** |
| **Trajectories** | What path from A → B? | Start role, target role, stages, milestones |

**Containment (target model):**

```
Trajectory (catalog)
  ├── start_role  → Role level (taxonomy level_id)
  ├── target_role → Role level (taxonomy level_id)
  ├── stages[]
  │     ├── role_during_stage (optional level reference)
  │     ├── milestones[]
  │     └── skills_to_acquire[] → Skills (keys + proficiency)
  └── document JSON (full detail)

Role (taxonomy level)
  ├── track_id, ordinal, canonical_title, aliases[]
  └── expected_skills[] → Skills (keys, min proficiency)

Skills (catalog)
  └── key, label, category, aliases[]
```

**User instance (per Riser):**

```
user_trajectories
  ├── selected path → trajectory_path_options → catalog trajectory_id
  ├── trajectory_stages / milestones / skills (copied from catalog, progress tracked)
  └── profile.skills[] → Skills catalog keys
```

---

## Entity relationship (target)

```mermaid
erDiagram
  skills ||--o{ role_level_skills : "expected for"
  role_tracks ||--|{ role_levels : contains
  role_levels ||--o{ role_aliases : has
  role_levels ||--o{ role_level_skills : expects

  career_trajectories ||--|| role_levels : start_level_id
  career_trajectories ||--|| role_levels : target_level_id
  career_trajectories ||--o{ trajectory_stage_skills : "skills_to_acquire in JSON"

  profiles ||--o{ skills : "skills[] keys"
  user_trajectories ||--o{ trajectory_path_options : has
  trajectory_path_options }o--|| career_trajectories : catalog_trajectory_id
  user_trajectories ||--o{ trajectory_skills : progress
```

---

## 1. Skills catalog (exists today)

**Owner:** Node backend  
**Table:** `skills` (`apps/backend/src/db/schema/skills.ts`)  
**Source of truth:** `@lyftrr/constants` `SKILLS` (48 MVP skills), seeded via `npm run seed:skills`  
**Cache:** Redis + `GLOBAL_SKILL_ALIASES` in `skills-catalog.service.ts`

| Column | Purpose |
|--------|---------|
| `key` | Stable ID, e.g. `system_design`, `cloud_aws` |
| `label` | Display name, e.g. `System Design` |
| `category` | `technical` \| `leadership` \| `domain` \| `soft` |
| `aliases` | JSON array (empty in seed; code adds global aliases) |
| `is_active`, `sort_order` | Catalog management |

**Not the same as:** role titles (SDE-1), trajectory free-text skill strings.

---

## 2. Role taxonomy (planned — partial sample)

**Owner:** AI service (isolated data)  
**Sample:** `apps/AI/taxonomy/v1/sample-taxonomy.json`  
**Design:** [improvements.md — isolated career taxonomy](./improvements.md#proposed-isolated-career-taxonomy-data-model)

| Entity | Purpose |
|--------|---------|
| `role_tracks` | Ladder family, e.g. `product_ic_eng`, `product_eng_management` |
| `role_levels` | Canonical title + **ordinal** within track, e.g. `product_ic_eng.sde_3` |
| `role_aliases` | Title strings → `level_id`, e.g. `SDE-3`, `Senior SDE` |

### Proposed: map skills onto roles

Roles are **not only** a bag of skills, but each level should declare **expected / typical skills** for matching and gaps.

```sql
-- New join table (proposed)
CREATE TABLE role_level_skills (
  level_id     TEXT NOT NULL REFERENCES role_levels(level_id),
  skill_key    TEXT NOT NULL REFERENCES skills(key),
  proficiency  TEXT NOT NULL DEFAULT 'intermediate',  -- entry | intermediate | advanced
  importance   TEXT NOT NULL DEFAULT 'core',         -- core | nice_to_have
  PRIMARY KEY (level_id, skill_key)
);
```

**Example (illustrative):**

| level_id | skill_key | proficiency | importance |
|----------|-----------|-------------|------------|
| `product_ic_eng.sde_1` | `python` | intermediate | core |
| `product_ic_eng.sde_1` | `javascript` | intermediate | core |
| `product_ic_eng.sde_3` | `system_design` | advanced | core |
| `product_ic_eng.sde_3` | `team_leadership` | intermediate | nice_to_have |
| `product_eng_management.em` | `team_leadership` | advanced | core |
| `product_eng_management.em` | `stakeholder_mgmt` | advanced | core |

**Use:**

- Resolve user `current_role` → `level_id` → compare `profile.skills[]` to `role_level_skills`
- Horizontal move: target level’s expected skills differ sharply from current (SDE → PM)
- Vertical move: target level skills largely **superset** of current level

---

## 3. Trajectory catalog (exists today)

**Owner:** AI service (Postgres `career_trajectories`)  
**DDL:** `infra/sql/002_career_trajectories.sql`  
**Seed:** `apps/AI/sample_trajectories.json`, `scripts/seed_trajectories.py`

A **trajectory** is a documented career path between two **roles**, with stages and skill acquisition over time.

### Catalog row structure

| Surface | Content |
|---------|---------|
| Columns | `trajectory_id`, `title`, `start_title`, `target_title`, `transition_type`, … |
| `document` JSONB | Full v2.0 schema (see below) |
| **Planned FKs** | `start_level_id`, `target_level_id` → `role_levels` |

### `document` JSON (roles + skills inside trajectory)

```json
{
  "start_role": {
    "title": "Senior Software Engineer",
    "alternate_titles": ["SDE-2", "..."],
    "key_skills": [
      { "skill": "System Design (module-level)", "proficiency_level": "intermediate" }
    ]
  },
  "target_role": {
    "title": "Staff Engineer",
    "key_skills": [ "..." ]
  },
  "stages": [
    {
      "title": "Own a Domain...",
      "role_during_stage": "Senior Software Engineer",
      "skills_to_acquire": [
        { "skill_name": "Distributed Systems Design", "skill_category": "technical", "proficiency_target": "advanced" }
      ],
      "milestones": [ "..." ]
    }
  ]
}
```

**Today:** `start_role` / `target_role` are **embedded role descriptions** (title + free-text skills).  
**Target:** FK to `role_levels` on the catalog row; `key_skills` / `skills_to_acquire` normalized to `skills.key` where possible.

### Containment rule

> **Trajectory contains roles; roles (at each level) reference skills.**

```
career_trajectories
  start_level_id  ──► role_levels (start)
  target_level_id ──► role_levels (target)
  document.stages[].skills_to_acquire  ──► skills.key (target)
  document.start_role.key_skills         ──► skills.key (target, denormalized)
```

---

## 4. Per-user trajectory state (exists today)

When a user selects a path, catalog content is **copied** into normalized tables:

| Table | Maps from catalog |
|-------|-------------------|
| `trajectory_path_options` | Path card + `catalog_trajectory_id` |
| `trajectory_stages` | `document.stages[]` |
| `trajectory_milestones` | stage milestones |
| `trajectory_skills` | stage `skills_to_acquire` (text `skill_name`, progress status) |

User **profile** holds `skills: string[]` — validated **skills catalog keys**, not role levels.

---

## Current vs target alignment

| Link | Today | Target |
|------|--------|--------|
| Profile → Skills catalog | ✅ Keys validated via `skills-validation.service` | Same |
| Profile roles → Role taxonomy | ❌ Free text only | `level_id` on profile or resolve at runtime |
| Catalog trajectory → Role taxonomy | ❌ Titles in JSON only | `start_level_id`, `target_level_id` |
| Catalog skills → Skills catalog | ❌ Free text in JSON | Map to `skills.key` + optional unmapped bucket |
| Role level → Skills catalog | ❌ Not modeled | `role_level_skills` |
| Trajectory skill gaps | ⚠️ String compare | Key-based compare via normalized mapping |

---

## Skills in matching and roadmap

Skills connect to roles via `role_level_skills`, then flow into trajectory selection and the user’s walked roadmap. Full behavior spec: [improvements.md — Skills as soft signal](./improvements.md#skills-as-soft-signal-roles-matching-and-roadmap).

### Three uses (one data model)

| Use | Purpose |
|-----|---------|
| **Role resolution** | Soft signal alongside title — disambiguate vague roles, boost confidence |
| **Trajectory match** | Rerank leg: overlap with start/target level expectations |
| **Roadmap personalization** | Catalog skeleton + gap-driven skill focus |

### Readiness model

```mermaid
flowchart TB
  subgraph assess [Assessment at path select]
    P[profile.skills]
    S[start_level_id role_level_skills]
    T[target_level_id role_level_skills]
    P --> CR[current-role readiness\nmissing core for start]
    P --> TR[transition readiness\nmissing core for target]
    S --> CR
    T --> TR
  end
  subgraph roadmap [Personalized roadmap]
    CAT[catalog stages milestones skills]
    CR --> PRE[prep / emphasis before stage 1]
    TR --> GAP[extra or prioritized skills in stages]
    CAT --> PRE
    CAT --> GAP
    PRE --> OUT[user trajectory_stages + trajectory_skills]
    GAP --> OUT
  end
```

- **Current-role readiness:** missing **core** skills for the path’s start level → front-load before transition stages.
- **Transition readiness:** missing **core** skills for target level → ensure roadmap covers them (catalog stage or explicit gap row).
- Catalog provides **structure**; skills provide **flavor and priority** — including LLM-generated fallback paths.

### Containment (unchanged)

```
role_level_skills  →  defines expectations per level
career_trajectories  →  stages + skills_to_acquire (normalized to skills.key)
user instance  →  personalized copy of catalog + gap overlay
```

---

## Movement + skills (target behavior)

After role taxonomy + `role_level_skills`:

```mermaid
flowchart LR
  P[Profile: roles + skill keys] --> RL[Resolve role levels]
  RL --> M[Vertical or horizontal?]
  M --> F[Filter trajectories by level_ids]
  F --> H[Hybrid rank]
  P --> SG[Skill gap vs target role_level_skills + catalog]
  H --> Cards[Top 4 path cards]
  SG --> Cards
```

- **Vertical:** allow superset trajectories; skill gaps = target level skills minus profile
- **Horizontal:** strict target track; skill gaps often **large** (different `role_level_skills` set)

---

## Implementation notes

1. **Keep three stores** — `skills`, `role_*`, `career_trajectories` — linked by FKs, not one mega-taxonomy.
2. **Normalize catalog JSON skills** — migration script: map `key_skills[].skill` and `skills_to_acquire[].skill_name` to `skills.key` where match exists; else `skill_unmapped` table for editorial cleanup.
3. **Seed `role_level_skills`** after role taxonomy v1 + skills catalog stable.
4. **AI service** — optional read-only mirror of skills keys + role_level_skills for gap logic without calling Node per job.
5. **Do not conflate** domain skills (`fintech`) with `profile.industry` or role track industry — related but separate fields.

---

## File reference

| Concern | Path |
|---------|------|
| Skills schema | `apps/backend/src/db/schema/skills.ts` |
| Skills constants | `libs/constants/src/index.ts` |
| Skills catalog service | `apps/backend/src/services/skills-catalog.service.ts` |
| Profile validation | `apps/backend/src/services/skills-validation.service.ts` |
| Role taxonomy sample | `apps/AI/taxonomy/v1/sample-taxonomy.json` |
| Trajectory catalog SQL | `infra/sql/002_career_trajectories.sql` |
| **Full incremental DDL (skills + roles + links)** | `infra/sql/006_taxonomy_and_trajectory_skill_links.sql` |
| AI path / gap logic | `apps/AI/app/services/bff_trajectory_catalog.py` |
| AI search indexing | `apps/AI/app/services/trajectory_persist.py` |
| User trajectory tables | `apps/backend/src/db/schema/trajectory-*.ts` |

---

## Revision log

| Date | Change |
|------|--------|
| 2026-05-26 | Initial design: skills ⊂ roles ⊂ trajectories; proposed `role_level_skills` |
| 2026-05-26 | Skills in matching and roadmap: readiness model, link to improvements spec |
| 2026-05-26 | Incremental DDL: `infra/sql/006_taxonomy_and_trajectory_skill_links.sql` |
