import type { AuthAdapter, AuthUser, Session, AuthEventPayload } from './adapter';

// Clerk SDK is imported only inside this file — no Clerk imports may appear outside libs/auth
type ClerkBackendClient = Awaited<ReturnType<typeof importClerkClient>>;
let clerkClient: ClerkBackendClient | null = null;

async function importClerkClient() {
  const { createClerkClient } = await import('@clerk/backend');
  return createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });
}

async function getClerkClient(): Promise<ClerkBackendClient> {
  if (!clerkClient) {
    clerkClient = await importClerkClient();
  }
  return clerkClient;
}

export class ClerkAuthAdapter implements AuthAdapter {
  async getCurrentUser(request: Request): Promise<AuthUser | null> {
    try {
      const { verifyToken } = await import('@clerk/backend');
      const authHeader = (request as unknown as { headers: { get: (k: string) => string | null } }).headers.get('authorization');
      if (!authHeader?.startsWith('Bearer ')) return null;
      const token = authHeader.slice(7);
      return this.verifyToken(token);
    } catch {
      return null;
    }
  }

  async verifyToken(token: string): Promise<AuthUser | null> {
    try {
      const { verifyToken } = await import('@clerk/backend');
      const payload = await verifyToken(token, {
        secretKey: process.env['CLERK_SECRET_KEY'],
      });
      if (!payload?.sub) return null;
      const clerk = await getClerkClient();
      const clerkUser = await clerk.users.getUser(payload.sub);
      return {
        id: (clerkUser.publicMetadata['dbUserId'] as string) ?? clerkUser.id,
        clerkId: clerkUser.id,
        email: clerkUser.emailAddresses[0]?.emailAddress ?? '',
        name: [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' '),
        avatarUrl: clerkUser.imageUrl || null,
        userType: (clerkUser.publicMetadata['userType'] as 'riser' | 'lifter' | 'both') ?? 'riser',
      };
    } catch (err) {
      await this.logAuthEvent({
        action: 'AUTH_FAILURE',
        userId: null,
        method: null,
        ipAddress: null,
        reason: err instanceof Error ? err.message : String(err),
        timestamp: new Date(),
      });
      return null;
    }
  }

  async getSession(request: Request): Promise<Session | null> {
    const user = await this.getCurrentUser(request);
    if (!user) return null;
    return {
      userId: user.id,
      clerkSessionId: 'clerk-session',
      expiresAt: new Date(Date.now() + 3600 * 1000),
    };
  }

  async setOnboardingComplete(userId: string, userType?: 'riser' | 'lifter' | 'both'): Promise<void> {
    const clerk = await getClerkClient();
    const clerkUser = await clerk.users.getUser(userId);
    // Persist userType in public metadata so the client can branch on it (e.g.
    // route Lifters to their own experience). Clerk deep-merges, so passing only
    // these keys keeps existing metadata intact. onboarding_phase is explicitly
    // cleared here — it only ever tracks an in-progress multi-phase flow (fresh
    // dual signup, or an existing account Adding a Role), and once onboarding is
    // actually complete there's nothing left for it to gate; leaving it set would
    // let proxy.ts keep allowing re-entry into an onboarding sub-flow that's done.
    await clerk.users.updateUserMetadata(clerkUser.id, {
      publicMetadata: {
        onboardingComplete: true,
        onboarding_phase: null,
        ...(userType ? { userType } : {}),
      },
    });
  }

  async clearOnboardingComplete(userId: string): Promise<void> {
    const clerk = await getClerkClient();
    const clerkUser = await clerk.users.getUser(userId);
    // Clerk deep-merges metadata — omitting a key does not remove it; null deletes the key.
    // userType/onboarding_phase must be cleared here too: setOnboardingComplete and
    // setOnboardingPhase write them elsewhere, and if this reset only cleared
    // onboardingComplete, a stale userType/onboarding_phase from a prior run would
    // outlive a DB-level role reset (DRIFT-062) and mis-route the next onboarding pass.
    await clerk.users.updateUserMetadata(clerkUser.id, {
      publicMetadata: { onboardingComplete: null, userType: null, onboarding_phase: null },
    });
  }

  async setOnboardingPhase(
    userId: string,
    phase: 'both_lifter_phase' | 'adding_lifter_role' | 'adding_riser_role',
  ): Promise<void> {
    const clerk = await getClerkClient();
    const clerkUser = await clerk.users.getUser(userId);
    await clerk.users.updateUserMetadata(clerkUser.id, {
      publicMetadata: { onboarding_phase: phase },
    });
  }

  /** Updates userType alone — used when Add a Role merges the DB role, so
   * userType-gated UI (e.g. the Riser/Lifter dashboard toggle) reflects the
   * merge immediately rather than waiting for the new role's onboarding
   * (still pending at this point) to finish. */
  async setUserType(userId: string, userType: 'riser' | 'lifter' | 'both'): Promise<void> {
    const clerk = await getClerkClient();
    const clerkUser = await clerk.users.getUser(userId);
    await clerk.users.updateUserMetadata(clerkUser.id, {
      publicMetadata: { userType },
    });
  }

  async logAuthEvent(event: AuthEventPayload): Promise<void> {
    // Auth events are written to audit_logs via the webhook handler (session events)
    // or directly here for AUTH_FAILURE events caught at token verification time.
    // This is a no-op at the adapter level — the webhook handler (apps/backend) writes
    // to audit_logs via Drizzle. The interface method exists for testability.
    // In production, AUTH_FAILURE is caught in verifyToken and the backend logs it.
    void event;
  }
}
