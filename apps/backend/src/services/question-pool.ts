/**
 * Which skills the baseline questionnaire may ask about, given a target level's
 * expectations and the current level's.
 *
 * The one thing to understand before changing anything here: **curated ladders
 * are not cumulative.** Measured over the eleven curated levels in
 * `apps/AI/taxonomy/v1/role_level_skills.json`, `sde_3 → sde_4` *drops*
 * `api_design` and `mentoring` — both `core` one level down — and `sde_2 → sde_3`
 * drops `communication` and `python`. A higher level's expectation set is a
 * statement about what is distinctive at that level, not a superset of
 * everything below it. So a literal "ask about the target only, always" would
 * skip foundations the target level assumes but never restates, and an SDE 3
 * moving to SDE 4 would get four questions with two of yesterday's core skills
 * missing. That is why a same-track move unions the two sets rather than
 * replacing one with the other.
 *
 * Equally important in the other direction: for a genuine career switch the
 * current role's skills are *not* what the Riser must be ready for, and
 * including them would dilute a readiness score with irrelevance. Hence the
 * asymmetry between the three cases.
 *
 * Pure by design — no I/O. `relatedness.ts` decides the case; this decides the
 * pool. The wire mapping (proficiency label, skill label fallback) stays in
 * `baseline-questionnaire.service.ts`.
 */
import type { Relatedness } from './relatedness';

/** Why a question is being asked, carried through to the client's copy. */
export type QuestionOrigin = 'target' | 'shared' | 'current';

/** One `role_level_skills` row, as the questionnaire reads it. */
export type ExpectationRow = {
  skillKey: string;
  importance: 'core' | 'nice_to_have';
  /** `role_level_skills.min_proficiency`, 0–3. */
  minProficiency: number;
  /** Optional human label; the AI planner derives one when absent. */
  label?: string;
};

/** An expectation plus the leg it came from. */
export type PooledSkill = ExpectationRow & { origin: QuestionOrigin };

/** `core` outranks `nice_to_have`. */
function isStronger(
  a: ExpectationRow['importance'],
  b: ExpectationRow['importance'],
): boolean {
  return a === 'core' && b !== 'core';
}

/**
 * Merge a target row with a current row for the same skill key.
 *
 * `minProficiency`: **the target wins.** The question must be pitched at the bar
 * the Riser is moving toward; taking the current role's bar under-measures
 * readiness for the target.
 *
 * `importance`: **the stronger wins**, which is deliberately *not* "the target
 * wins". Both flips observed in the curated data go `nice_to_have → core` at the
 * higher level (`api_design` and `mentoring` from `sde_2` to `sde_3`), so the two
 * rules agree there. They only diverge if editorial later downgrades a key at
 * the target level, and there "stronger wins" keeps it asked while "target wins"
 * would demote it. The costs are asymmetric: over-asking costs one question,
 * under-asking hides a gap in a readiness assessment.
 */
function mergeCollision(
  target: ExpectationRow,
  current: ExpectationRow,
): PooledSkill {
  return {
    skillKey: target.skillKey,
    minProficiency: target.minProficiency,
    importance: isStronger(current.importance, target.importance)
      ? current.importance
      : target.importance,
    label: target.label ?? current.label,
    origin: 'shared',
  };
}

/** Core first, then stable by insertion order, so a cap truncates the least important. */
function coreFirst(rows: PooledSkill[]): PooledSkill[] {
  const core = rows.filter((r) => r.importance === 'core');
  const rest = rows.filter((r) => r.importance !== 'core');
  return [...core, ...rest];
}

/**
 * Compose the question pool.
 *
 * | Case | Pool | Why |
 * |---|---|---|
 * | `same_track`      | `T ∪ C` | ladders are not cumulative (see the module note) |
 * | `same_function`   | `T`     | the target defines the job; keys shared with C are already in T |
 * | `different_field` | `T`     | same, plus a blocking invariant: no key unique to C may appear |
 *
 * `same_function` and `different_field` produce the *same* pool. They are kept
 * distinct because they differ in two user-visible ways: the framing copy, and
 * the `origin` tag — in a same-function move a key present in both sets is
 * `shared` and can be introduced as "you already do this, at a higher bar",
 * whereas in a different-field move every key is `target`.
 *
 * Note what does **not** happen here: credit for what the Riser already knows
 * comes from `user_skills`, never from `currentRows`. This is the most common
 * misreading of "the current role contributes" — C contributes *questions*,
 * never *answers*. The skip-known logic is the AI planner's `_is_fully_known`
 * and is untouched.
 */
export function composePool(
  relatedness: Relatedness,
  targetRows: ExpectationRow[],
  currentRows: ExpectationRow[],
): PooledSkill[] {
  const currentByKey = new Map(currentRows.map((r) => [r.skillKey, r]));

  if (relatedness === 'same_track') {
    const out: PooledSkill[] = targetRows.map((t) => {
      const c = currentByKey.get(t.skillKey);
      return c ? mergeCollision(t, c) : { ...t, origin: 'target' as const };
    });

    // The foundations the target level assumes but does not restate.
    const targetKeys = new Set(targetRows.map((r) => r.skillKey));
    for (const c of currentRows) {
      if (!targetKeys.has(c.skillKey)) {
        out.push({ ...c, origin: 'current' });
      }
    }
    return coreFirst(out);
  }

  // same_function and different_field: the target defines the job.
  return coreFirst(
    targetRows.map((t) => ({
      ...t,
      // A key the Riser's current role also expects is still a target
      // expectation — it is simply one they can be told they already do.
      origin: currentByKey.has(t.skillKey) && relatedness === 'same_function'
        ? ('shared' as const)
        : ('target' as const),
    })),
  );
}
