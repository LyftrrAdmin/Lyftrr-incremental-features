export type UserType = 'riser' | 'lifter' | 'both';

export interface AuthUser {
  id: string;
  clerkId: string;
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
  getCurrentUser(request: Request): Promise<AuthUser | null>;
  verifyToken(token: string): Promise<AuthUser | null>;
  getSession(request: Request): Promise<Session | null>;
}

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
