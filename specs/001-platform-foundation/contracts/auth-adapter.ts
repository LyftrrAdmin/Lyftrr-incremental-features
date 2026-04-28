/**
 * AuthAdapter contract — libs/auth/src/adapter.ts
 *
 * All authentication operations in feature code MUST go through this interface.
 * Direct Clerk SDK imports outside libs/auth are a linting error (FR-015).
 *
 * This interface ensures switching from Clerk to custom JWT requires
 * implementing a new class — zero changes to feature code.
 */

export type UserType = 'riser' | 'lifter' | 'both';

export interface AuthUser {
  id: string;           // Internal DB UUID
  clerkId: string;      // Clerk external user ID
  email: string;
  name: string;
  avatarUrl: string | null;
  userType: UserType;
}

export interface Session {
  userId: string;
  clerkSessionId: string;
  expiresAt: Date;
}

export interface AuthAdapter {
  /**
   * Extract and verify the authenticated user from a request.
   * Returns null if the request is unauthenticated or the token is invalid.
   */
  getCurrentUser(request: Request): Promise<AuthUser | null>;

  /**
   * Verify a raw JWT/session token string.
   * Returns null if the token is invalid or expired.
   */
  verifyToken(token: string): Promise<AuthUser | null>;

  /**
   * Get the session metadata for a request.
   * Returns null if no valid session exists.
   */
  getSession(request: Request): Promise<Session | null>;
}

/**
 * Stub implementation for use in unit tests.
 * Inject this instead of ClerkAuthAdapter in test environments.
 */
export class StubAuthAdapter implements AuthAdapter {
  private user: AuthUser | null;

  constructor(user: AuthUser | null = null) {
    this.user = user;
  }

  async getCurrentUser(_request: Request): Promise<AuthUser | null> {
    return this.user;
  }

  async verifyToken(_token: string): Promise<AuthUser | null> {
    return this.user;
  }

  async getSession(_request: Request): Promise<Session | null> {
    if (!this.user) return null;
    return {
      userId: this.user.id,
      clerkSessionId: 'stub-session',
      expiresAt: new Date(Date.now() + 3600 * 1000),
    };
  }
}
