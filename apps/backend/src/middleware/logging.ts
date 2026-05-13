import pinoHttp from 'pino-http';
import { resolveRequestId } from '../lib/correlation-id';

export const loggingMiddleware = pinoHttp({
  genReqId: (req) => resolveRequestId(req.headers),
  customProps: (req) => ({
    correlationId: req.id,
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
