import { describe, it, expect, beforeEach, vi } from 'vitest';
import express from 'express';
import supertest from 'supertest';

// T017: Integration test for GET /api/auth/callback (new user, Google)

// Mock DB — prevent real DB connections in unit tests
const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockReturning = vi.fn();
const mockWhere = vi.fn();
const mockLimit = vi.fn();
const mockFrom = vi.fn();
const mockInnerJoin = vi.fn();
const mockValues = vi.fn();
const mockOnConflictDoNothing = vi.fn();

vi.mock('../../db', () => ({
  getDb: () => ({
    insert: mockInsert,
    select: mockSelect,
  }),
  schema: {
    users: { clerk_id: 'clerk_id', email: 'email', id: 'id' },
    oauthProviders: { user_id: 'user_id', provider: 'provider', provider_id: 'provider_id' },
    auditLogs: { actor_user_id: 'actor_user_id', action: 'action' },
  },
}));

vi.mock('../../services/auth/dedup.service', () => ({
  checkDuplicate: vi.fn().mockResolvedValue({ outcome: 'new_user' }),
}));

vi.mock('../../services/auth/routing.service', () => ({
  decodeStateParam: vi.fn((state: string) => {
    const parts = state.split(':');
    return { nonce: parts[0], planTier: parts[1] };
  }),
  mapDedupOutcomeToCallbackResult: vi.fn().mockReturnValue({
    outcome: 'new_user',
    redirectTo: '/onboarding',
  }),
}));

vi.mock('../../services/auth/linkedin-import.service', () => ({
  importLinkedInProfile: vi.fn().mockResolvedValue({}),
}));

// Reset CSRF nonce store between tests
vi.mock('../../services/auth/csrf-nonce.store', () => {
  const consumed = new Set<string>();
  return {
    csrfNonceStore: {
      validate: vi.fn((nonce: string) => {
        if (consumed.has(nonce)) return false;
        consumed.add(nonce);
        return true;
      }),
      _reset: () => consumed.clear(),
    },
  };
});

import { callbackRouter } from '../../routes/auth/callback';
import { csrfNonceStore } from '../../services/auth/csrf-nonce.store';
import { checkDuplicate } from '../../services/auth/dedup.service';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth/callback', callbackRouter);
  return app;
}

describe('GET /api/auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (csrfNonceStore as any)._reset?.();

    // Default: new user flow
    mockInsert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: 'new-user-uuid', clerk_id: 'clerk_abc', email: 'new@example.com' }]),
        onConflictDoNothing: vi.fn().mockResolvedValue([]),
      }),
    });

    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([]) }),
        }),
        where: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([]) }),
      }),
    });
  });

  it('redirects new user to /onboarding', async () => {
    const app = buildApp();
    const res = await supertest(app)
      .get('/api/auth/callback?code=test_code&state=nonce_fresh&provider=google')
      .set('x-clerk-user-id', 'clerk_abc')
      .set('x-clerk-user-email', 'new@example.com')
      .set('x-clerk-user-name', 'New User');

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('/onboarding');
  });

  it('returns 400 on CSRF nonce replay (second identical request)', async () => {
    const app = buildApp();
    // First request — consumes the nonce
    await supertest(app)
      .get('/api/auth/callback?code=test_code&state=nonce_replay&provider=google')
      .set('x-clerk-user-id', 'clerk_abc')
      .set('x-clerk-user-email', 'new@example.com')
      .set('x-clerk-user-name', 'New User');

    // Second request with same nonce — must be rejected
    const res = await supertest(app)
      .get('/api/auth/callback?code=test_code&state=nonce_replay&provider=google')
      .set('x-clerk-user-id', 'clerk_abc')
      .set('x-clerk-user-email', 'new@example.com')
      .set('x-clerk-user-name', 'New User');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('STATE_MISMATCH');
  });

  it('returns 400 when required params are missing', async () => {
    const app = buildApp();
    const res = await supertest(app).get('/api/auth/callback?code=test_code');
    expect(res.status).toBe(400);
  });
});
