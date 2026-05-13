import { randomUUID } from 'crypto';
import type { IncomingHttpHeaders } from 'http';

const REQUEST_ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

function headerValue(headers: IncomingHttpHeaders, name: string): string | undefined {
  const v = headers[name];
  if (Array.isArray(v)) return v[0];
  return typeof v === 'string' ? v : undefined;
}

/**
 * Prefer client/gateway ids so logs align across services (AI API, BFF, etc.).
 */
export function incomingRequestCorrelationId(headers: IncomingHttpHeaders): string | undefined {
  const raw =
    headerValue(headers, 'x-request-id') ?? headerValue(headers, 'x-correlation-id');
  if (raw === undefined) return undefined;
  const s = raw.trim().slice(0, 128);
  if (!s || !REQUEST_ID_RE.test(s)) return undefined;
  return s;
}

export function resolveRequestId(headers: IncomingHttpHeaders): string {
  return incomingRequestCorrelationId(headers) ?? randomUUID();
}
