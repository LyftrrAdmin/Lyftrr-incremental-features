import type { Logger } from 'pino';
import type { Request } from 'express';

type WithLog = Request & { log?: Logger };

/** Prefer pino-http `req.log` so records include the same req id / correlation as access logs. */
export function businessLogger(req: Request): Logger | undefined {
  return (req as WithLog).log;
}
