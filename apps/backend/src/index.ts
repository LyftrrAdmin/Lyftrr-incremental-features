import express from 'express';
import cors from 'cors';
import { config } from './config';
import { loggingMiddleware } from './middleware/logging';
import { createRateLimitMiddleware } from './middleware/rate-limit';
import { healthRouter } from './routes/health';
import { closeDb } from './db';

const app = express();

const ALLOWED_ORIGINS = (process.env['FRONTEND_URL'] || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
}));
app.use(express.json());

// Middleware order required:
// 1. Logging — generates reqId on every request (must run first)
// 2. Health — must not be rate-limited (plain infra check)
// 3. Rate limit — default general limit after health bypass
app.use(loggingMiddleware);
app.use('/health', healthRouter);
app.use(createRateLimitMiddleware('general-auth'));

const server = app.listen(config.PORT, () => {
  console.log(`[lyftrr-api] running on port ${config.PORT}`);
});

export { createRateLimitMiddleware };

function shutdown(signal: string) {
  console.log(`[lyftrr-api] ${signal}, closing…`);
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
