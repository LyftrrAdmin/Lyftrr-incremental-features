import { describe, it, expect } from 'vitest';
import {
  withEmailChannelBackfilled,
  DEFAULT_NOTIFICATION_PREFS,
} from '../../services/user-settings.service';

describe('withEmailChannelBackfilled', () => {
  it('returns defaults when there is no stored row', () => {
    expect(withEmailChannelBackfilled(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
  });

  it('leaves a fully up-to-date row untouched', () => {
    expect(withEmailChannelBackfilled(DEFAULT_NOTIFICATION_PREFS)).toEqual(DEFAULT_NOTIFICATION_PREFS);
  });

  it('backfills the email channel for a row saved before it existed', () => {
    // Simulates JSONB persisted before the `email` field was added — cast
    // through `unknown` since the current type requires it.
    const legacyStored = {
      sessionReminders: { push: true, inApp: true },
      trajectoryUpdates: { push: true, inApp: true },
      communityActivity: { push: false, inApp: true },
      systemAlerts: { push: true, inApp: true },
    } as unknown as typeof DEFAULT_NOTIFICATION_PREFS;

    const result = withEmailChannelBackfilled(legacyStored);
    expect(result.sessionReminders).toEqual({ push: true, inApp: true, email: DEFAULT_NOTIFICATION_PREFS.sessionReminders.email });
    expect(result.communityActivity).toEqual({ push: false, inApp: true, email: DEFAULT_NOTIFICATION_PREFS.communityActivity.email });
    // Existing (non-email) values must be preserved exactly, not reset to defaults.
    expect(result.sessionReminders.push).toBe(true);
    expect(result.communityActivity.push).toBe(false);
  });

  it('preserves an explicitly-set email value rather than overwriting it', () => {
    const stored = {
      ...DEFAULT_NOTIFICATION_PREFS,
      sessionReminders: { push: true, inApp: true, email: false },
    };
    const result = withEmailChannelBackfilled(stored);
    expect(result.sessionReminders.email).toBe(false);
  });
});
