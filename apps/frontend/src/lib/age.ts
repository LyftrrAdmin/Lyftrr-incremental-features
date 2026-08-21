// Shared age-from-date-of-birth helper for any frontend form that needs a
// minimum-age gate (e.g. settings-profile/edit). Mirrors the inline computeAge
// in RegisterPanel.tsx's signup age-gate — kept here as a reusable function so
// later forms don't reimplement the same date math.

/**
 * Age in whole years from an ISO (yyyy-mm-dd) date-of-birth string. Returns
 * null when dobStr can't be parsed — callers treat that as "no age claim yet",
 * not as passing or failing an age gate.
 */
export function computeAge(dobStr: string): number | null {
  const dobDate = new Date(dobStr);
  if (Number.isNaN(dobDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dobDate.getFullYear();
  const monthDiff = today.getMonth() - dobDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dobDate.getDate())) age--;
  return age;
}

/** True only when dobStr parses AND computes to an age of at least minAge. */
export function isAtLeastAge(dobStr: string, minAge: number): boolean {
  const age = computeAge(dobStr);
  return age !== null && age >= minAge;
}
