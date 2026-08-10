import { Router } from 'express';
import { requireAdminUser } from '../../lib/require-admin';
import { getPlatformMetrics } from '../../services/admin-metrics.service';

export const adminMetricsRouter = Router();

// GET /api/admin/metrics — basic platform-health snapshot (sessions today,
// DAU/MAU, active Lifters, gross revenue, pending verifications). See
// admin-metrics.service.ts for exactly what each number means.
adminMetricsRouter.get('/', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  try {
    const metrics = await getPlatformMetrics();
    res.json(metrics);
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
