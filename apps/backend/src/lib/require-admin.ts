import type { Request, Response } from 'express';

export async function requireAdmin(req: Request, res: Response): Promise<boolean> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'unauthorized' });
    return false;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const { verifyToken, createClerkClient } = await import('@clerk/backend');

    // Verify the token and extract userId
    const payload = await verifyToken(token, { secretKey: process.env['CLERK_SECRET_KEY'] });
    const userId = payload.sub;

    // privateMetadata is not in the JWT by default — fetch directly from Clerk API.
    // For better performance in production, add `role` to the Clerk JWT template
    // (Configure → Sessions in Clerk dashboard) so this API call is not needed.
    const clerk = createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });
    const user = await clerk.users.getUser(userId);
    const meta = user.privateMetadata as Record<string, unknown> | undefined;

    if (meta?.['role'] !== 'admin') {
      res.status(403).json({ error: 'forbidden' });
      return false;
    }
    return true;
  } catch {
    res.status(401).json({ error: 'invalid_token' });
    return false;
  }
}
