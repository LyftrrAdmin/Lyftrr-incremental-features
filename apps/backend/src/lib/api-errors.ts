import type { Response } from 'express';
import { config } from '../config';

/** Avoid leaking Zod field paths in production API responses. */
export function sendValidationError(
  res: Response,
  errorCode: string,
  details?: unknown,
  status = 400,
): void {
  if (config.NODE_ENV === 'production') {
    res.status(status).json({ error: errorCode });
    return;
  }

  res.status(status).json(
    details !== undefined ? { error: errorCode, details } : { error: errorCode },
  );
}
