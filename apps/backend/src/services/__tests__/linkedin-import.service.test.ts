import { describe, it, expect, vi, afterEach } from 'vitest';

// T014: Failing tests for linkedin-import.service.ts

import { importLinkedInProfile } from '../auth/linkedin-import.service';

describe('linkedin-import.service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns full profile when all fields are populated', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        localizedFirstName: 'Arjun',
        localizedLastName: 'Mehta',
        headline: 'Senior Engineer at Acme',
        profilePicture: { displayImage: 'https://cdn.linkedin.com/pic.jpg' },
      }),
    }));

    const profile = await importLinkedInProfile('access_token_123');
    expect(profile).toMatchObject({ firstName: 'Arjun', lastName: 'Mehta' });
  });

  it('silently omits missing fields on partial import', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        localizedFirstName: 'Priya',
        // headline and picture absent
      }),
    }));

    const profile = await importLinkedInProfile('access_token_partial');
    expect(profile.firstName).toBe('Priya');
    expect(profile.headline).toBeUndefined();
    expect(profile.avatarUrl).toBeUndefined();
  });

  it('returns empty object on timeout (3s) and does not throw', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 5000)),
    ));

    const profile = await importLinkedInProfile('access_token_slow');
    expect(profile).toEqual({});
  });

  it('returns empty object on fetch error and does not throw', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));

    const profile = await importLinkedInProfile('access_token_broken');
    expect(profile).toEqual({});
  });
});
