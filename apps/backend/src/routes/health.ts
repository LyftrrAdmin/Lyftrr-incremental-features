import { Router } from 'express';
import { getPool } from '../db';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export const dbStatusRouter = Router();

dbStatusRouter.get('/', async (_req, res) => {
  const pool = getPool();
  if (!pool) {
    res.json({
      connected: false,
      reason: 'missing_database_url',
      message: 'Set DATABASE_URL to connect (see apps/backend/.env.example).',
    });
    return;
  }

  try {
    const versionRow = await pool.query<{ version: string; db: string }>(
      'SELECT version() AS version, current_database() AS db',
    );
    const extRow = await pool.query<{ extversion: string | null }>(
      "SELECT extversion FROM pg_extension WHERE extname = 'vector' LIMIT 1",
    );
    const extVersion = extRow.rows[0]?.extversion ?? null;
    const hnswSupported =
      extVersion !== null &&
      (() => {
        const [maj, min] = extVersion.split('.').map((x) => parseInt(x, 10));
        if (Number.isNaN(maj)) return false;
        if (maj > 0) return true;
        return !Number.isNaN(min) && min >= 5;
      })();

    res.json({
      connected: true,
      currentDatabase: versionRow.rows[0]?.db ?? null,
      postgresVersion: versionRow.rows[0]?.version ?? null,
      pgvector: {
        installed: extVersion !== null,
        extVersion,
        hnswIndexSupported: hnswSupported,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(503).json({
      connected: false,
      reason: 'query_failed',
      message,
      timestamp: new Date().toISOString(),
    });
  }
});
