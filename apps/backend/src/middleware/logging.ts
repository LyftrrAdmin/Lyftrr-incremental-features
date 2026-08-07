import pinoHttp from 'pino-http';
import { resolveRequestId } from '../lib/correlation-id';

// Request-class labels for capacity/cost analysis (client sizing ask, day 1):
// nav / ai / chat / scheduling, plus operational classes. First prefix match
// wins; anything unmatched is "nav" (simple fetch/navigation traffic).
const REQUEST_CLASSES: Array<[string, string]> = [
  ['/api/trajectory', 'ai'],
  ['/api/baseline', 'ai'],
  ['/api/pulse', 'ai'],
  ['/api/sessions', 'scheduling'],
  ['/api/chat', 'chat'],
  ['/api/messages', 'chat'],
  ['/api/community', 'chat'],
  ['/api/webhooks', 'webhook'],
  ['/api/payments', 'payment'],
  ['/api/admin', 'admin'],
  ['/health', 'health'],
  ['/api/db-status', 'health'],
];

export function classifyRequest(url: string): string {
  for (const [prefix, cls] of REQUEST_CLASSES) {
    if (url.startsWith(prefix)) return cls;
  }
  return 'nav';
}

export const loggingMiddleware = pinoHttp({
  genReqId: (req) => resolveRequestId(req.headers),
  customProps: (req) => ({
    correlationId: req.id,
    requestClass: classifyRequest(req.url ?? ''),
  }),
  redact: {
    paths: [
      'req.body.password',
      'req.body.email',
      'req.body.name',
      'req.headers.authorization',
      'req.headers.cookie',
      '*.token',
      '*.secret',
    ],
    censor: '[REDACTED]',
  },
  customLogLevel: (_req, res) => {
    if (res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  serializers: {
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: req.url,
    }),
    res: (res) => ({
      statusCode: res.statusCode,
    }),
  },
});
