import type { Response } from 'express';
import { SESSION_REFRESH_HEADER } from '@lyftrr/constants';

/**
 * Call this — and only this — on any response where the request just changed the
 * calling user's Clerk metadata (onboarding completion, future payment/plan changes,
 * etc). The frontend's authedFetch wrapper watches for this header on every
 * authenticated response and reloads the Clerk session automatically, so no individual
 * UI call site has to remember to do it. One function on this side, one place on the
 * other — new endpoints that mutate Clerk metadata just call this, nothing else changes.
 */
export function signalSessionRefresh(res: Response): void {
  res.setHeader(SESSION_REFRESH_HEADER, '1');
}
