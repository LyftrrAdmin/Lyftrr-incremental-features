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

export interface AuthEventPayload {
  action: 'SIGN_IN' | 'SIGN_OUT' | 'SIGN_UP' | 'TOKEN_REFRESH' | 'AUTH_FAILURE';
  userId: string | null;
  method: 'google' | 'linkedin' | 'email' | null;
  ipAddress: string | null;
  reason: string | null;
  timestamp: Date;
}

export interface AuthAdapter {
  getCurrentUser(request: Request): Promise<AuthUser | null>;
  verifyToken(token: string): Promise<AuthUser | null>;
  getSession(request: Request): Promise<Session | null>;
  setOnboardingComplete(userId: string, userType?: 'riser' | 'lifter' | 'both'): Promise<void>;
  clearOnboardingComplete(userId: string): Promise<void>;
  setOnboardingPhase(
    userId: string,
    phase: 'both_lifter_phase' | 'adding_lifter_role' | 'adding_riser_role',
  ): Promise<void>;
  /** Updates publicMetadata.userType alone, without touching onboardingComplete
   * or onboarding_phase — used when a role is merged (e.g. Add a Role) so
   * client-side userType-gated UI reflects it immediately, ahead of whatever
   * onboarding step still needs completing for that new role. */
  setUserType(userId: string, userType: 'riser' | 'lifter' | 'both'): Promise<void>;
  logAuthEvent(event: AuthEventPayload): Promise<void>;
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

  async setOnboardingComplete(_userId: string, _userType?: 'riser' | 'lifter' | 'both'): Promise<void> {
    // no-op in stub
  }

  async clearOnboardingComplete(_userId: string): Promise<void> {
    // no-op in stub
  }

  async setOnboardingPhase(
    _userId: string,
    _phase: 'both_lifter_phase' | 'adding_lifter_role' | 'adding_riser_role',
  ): Promise<void> {
    // no-op in stub
  }

  async setUserType(_userId: string, _userType: 'riser' | 'lifter' | 'both'): Promise<void> {
    // no-op in stub
  }

  async logAuthEvent(_event: AuthEventPayload): Promise<void> {
    // no-op in stub
  }
}
