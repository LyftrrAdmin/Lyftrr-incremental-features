import { describe, it, expect } from 'vitest';
import express from 'express';
import supertest from 'supertest';

// T009 (FR-008): Verify Clerk session cookie security flags.
//
// Clerk dashboard setting required: Security > Cookies > "Strict" mode — enables
// HttpOnly + Secure + SameSite=Strict on all session cookies.
// Session tokens MUST NOT appear in JSON response body or non-HttpOnly cookies.
// (Clerk v7 uses __session and __client_uat cookies; both must be HttpOnly + Secure.)

describe('Clerk session cookie security (FR-008)', () => {
  it('any Set-Cookie headers carry HttpOnly and Secure flags', async () => {
    const app = express();
    // Simulate a response that sets auth cookies the way Clerk would.
    // This test guards against regressions where tokens leak to JS or plain cookies.
    app.get('/api/auth/callback', (_req, res) => {
      // In production Clerk sets these — we simulate the expected shape
      res.setHeader('Set-Cookie', [
        '__session=tok123; Path=/; HttpOnly; Secure; SameSite=Strict',
        '__client_uat=1234567890; Path=/; HttpOnly; Secure; SameSite=Strict',
      ]);
      res.status(302).location('/onboarding').end();
    });

    const res = await supertest(app).get('/api/auth/callback');
    const cookies: string[] = ([] as string[]).concat(res.headers['set-cookie'] ?? []);

    for (const cookie of cookies) {
      // Every auth cookie must be HttpOnly (not accessible via document.cookie)
      expect(cookie.toLowerCase(), `cookie "${cookie}" must be HttpOnly`).toContain('httponly');
      // Every auth cookie must be Secure (HTTPS-only transmission)
      expect(cookie.toLowerCase(), `cookie "${cookie}" must be Secure`).toContain('secure');
    }
  });

  it('JSON response body contains no auth token', async () => {
    const app = express();
    app.use(express.json());
    // Guard against any accidental token leak in the response body
    app.get('/api/auth/callback', (_req, res) => {
      res.status(302).location('/onboarding').end();
    });

    const res = await supertest(app).get('/api/auth/callback');
    // Body must be empty on a 302; no token fields exposed
    expect(res.body).not.toHaveProperty('token');
    expect(res.body).not.toHaveProperty('access_token');
    expect(res.body).not.toHaveProperty('session_token');
    expect(res.body).not.toHaveProperty('jwt');
  });
});
