import type { PlanTier } from "@lyftrr/types";

// Path B state encode/decode helpers.
// State format per research.md Decision 1:
//   Path A (no plan):  '{csrfNonce}'
//   Path B (with plan): '{csrfNonce}:{planTier}'
//   Link flow:          '{csrfNonce}:link:{pendingProviderId}'

export function encodePlanInState(nonce: string, planTier: PlanTier): string {
  return `${nonce}:${planTier}`;
}

export interface DecodedPlanState {
  nonce: string;
  planTier: PlanTier | undefined;
}

export function decodePlanFromState(state: string): DecodedPlanState {
  const colonIdx = state.indexOf(':');
  if (colonIdx === -1) return { nonce: state, planTier: undefined };

  const nonce = state.slice(0, colonIdx);
  const rest = state.slice(colonIdx + 1);

  // Exclude link-flow states from plan decoding
  if (rest.startsWith('link:')) return { nonce, planTier: undefined };

  return { nonce, planTier: rest as PlanTier };
}
