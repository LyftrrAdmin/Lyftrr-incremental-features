import type { DedupOutcome } from './dedup.service';
import type { AuthCallbackOutcome } from '@lyftrr/types';
import { REDIRECT_PATHS } from '@lyftrr/constants';

export interface DecodedState {
  nonce: string;
  planTier?: string;
  linkPendingProviderId?: string;
}

// State format: '{csrfNonce}' | '{csrfNonce}:{planTier}' | '{csrfNonce}:link:{pendingProviderId}'
export function decodeStateParam(state: string): DecodedState {
  const parts = state.split(':');
  const nonce = parts[0];

  if (parts.length === 1) return { nonce };

  if (parts[1] === 'link') {
    return { nonce, linkPendingProviderId: parts.slice(2).join(':') };
  }

  return { nonce, planTier: parts[1] };
}

type RoutingDedupOutcome = DedupOutcome & {
  userType?: 'riser' | 'lifter' | 'both';
  onboardingComplete?: boolean;
};

export function mapDedupOutcomeToCallbackResult(
  dedupOutcome: RoutingDedupOutcome,
  state: DecodedState,
): AuthCallbackOutcome {
  switch (dedupOutcome.outcome) {
    case 'new_user':
      return {
        outcome: 'new_user',
        redirectTo: '/onboarding',
        planTier: state.planTier as ('discover' | 'rise' | 'accelerate') | undefined,
      };

    case 'returning_user': {
      const userType = dedupOutcome.userType ?? 'riser';

      if (dedupOutcome.onboardingComplete === false) {
        return { outcome: 'resume_onboarding', redirectTo: '/onboarding' };
      }

      const redirectTo = userType === 'lifter' ? REDIRECT_PATHS.LIFTER_HOME : REDIRECT_PATHS.RISER_HOME;
      return { outcome: 'returning_user', redirectTo, userType };
    }

    case 'dedup_collision':
      return {
        outcome: 'dedup_collision',
        redirectTo: '/auth/link-account',
        pendingProvider: dedupOutcome.existingProvider as 'google' | 'linkedin' | 'apple',
      };
  }
}
