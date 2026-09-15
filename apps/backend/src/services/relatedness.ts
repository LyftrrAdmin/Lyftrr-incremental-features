/**
 * How related a Riser's current role is to their target role.
 *
 * This one value decides whether the baseline questionnaire asks only about the
 * target role or also about the current one. It is deliberately derived from
 * structured taxonomy data rather than from the Riser's self-declared
 * `movement_type`: someone who ticks "grow in track" and then names a target in
 * another function would otherwise get credit for transferable skills they do
 * not have. The declared value is kept as a fallback for when a leg is missing.
 *
 * Pure by design — no I/O, no clock, no database. The pool rules that consume it
 * live in `question-pool.ts`.
 */

/** Same track ⇒ the two ladders are the same job at different heights. */
export type Relatedness = 'same_track' | 'same_function' | 'different_field';

/** The declared movement, as stored in `profiles.movement_type`. */
export type MovementType = 'grow_in_track' | 'switch_careers' | 'exploring';

/** The minimum a resolved leg must expose for classification. */
export type RelatednessLeg = {
  trackId: string;
  /** `role_tracks.function`. Empty string when the track has none recorded. */
  function: string;
};

/**
 * `industry` is deliberately absent from `RelatednessLeg`, and this is the
 * reason: `role_tracks` carries both, and they disagree often. A Legal
 * Operations role at a tech company and one at a law firm are the same job, and
 * consulting `industry` would split them into "different field". Concretely, in
 * the curated taxonomy `it_services_ic` sits in industry "Information
 * Technology" while the other five sit in "Technology" — so an IT-services
 * engineer moving to an SDE ladder crosses `industry` and is still a related
 * move. Industry may inform question *wording* one day; it never decides the
 * case.
 */
function normalizeFunction(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Classify the move. See the three pinned properties in the tests:
 *  - `industry` is never consulted;
 *  - an empty `function` on either side means `different_field`, because a
 *    track with no function recorded is not evidence of relatedness;
 *  - the missing-leg fallback is generous on purpose. With no target leg there
 *    is no target pool at all, so the fallback is really choosing between
 *    "ask about the current role" (today's behaviour) and an empty pool that
 *    would render an unavailable card. `same_track` is the non-regressive answer.
 */
export function classifyRelatedness(
  current: RelatednessLeg | null,
  target: RelatednessLeg | null,
  movementType: MovementType | null,
): Relatedness {
  if (current && target) {
    if (current.trackId && current.trackId === target.trackId) {
      return 'same_track';
    }

    const currentFn = normalizeFunction(current.function);
    const targetFn = normalizeFunction(target.function);
    if (currentFn && targetFn && currentFn === targetFn) {
      // Different ladders, same job family: three of the six curated tracks
      // share `engineering`, so SDE -> EM and IT-services -> product-IC are
      // related moves and get credit for it.
      return 'same_function';
    }

    return 'different_field';
  }

  // A leg is missing, so nothing can be derived. Trust the declaration.
  if (movementType === 'switch_careers') return 'different_field';

  // 'grow_in_track', 'exploring', or nothing declared. An explorer with no
  // resolved target gets today's current-role questionnaire; once they name a
  // target that resolves, the derived rule above takes over and the declared
  // value stops mattering.
  return 'same_track';
}
