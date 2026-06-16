import type { Request } from 'express';

/**
 * Extracts and cryptographically verifies the Clerk user id (``sub``) from the
 * ``Authorization: Bearer <token>`` header.
 *
 * Returns the verified Clerk user id, or ``null`` if the header is missing, the
 * token is invalid/expired, or no secret is configured. This is the only
 * trustworthy way to identify the caller — a plaintext ``x-clerk-user-id``
 * header must never be trusted, as any client can forge it.
 */
export async function verifiedClerkUserId(req: Request): Promise<string | null> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice('Bearer '.length).trim();
  const secret = process.env['CLERK_SECRET_KEY'];
  if (!token || !secret) return null;

  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey: secret });
    const sub = payload?.sub;
    return typeof sub === 'string' && sub ? sub : null;
  } catch {
    return null;
  }
}
