import type { AuthAdapter, AuthUser, Session } from './adapter';

// Clerk SDK is imported only inside this file — no Clerk imports may appear outside libs/auth
let clerkClient: {
  users: { getUser: (userId: string) => Promise<{
    id: string;
    emailAddresses: { emailAddress: string }[];
    firstName: string | null;
    lastName: string | null;
    imageUrl: string;
    publicMetadata: Record<string, unknown>;
  }> }
} | null = null;

async function getClerkClient() {
  if (!clerkClient) {
    const { createClerkClient } = await import('@clerk/backend');
    clerkClient = createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });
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
    } catch {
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
}
