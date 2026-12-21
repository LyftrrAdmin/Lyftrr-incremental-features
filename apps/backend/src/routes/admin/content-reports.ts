import { Router } from 'express';
import { requireAdminUser } from '../../lib/require-admin';
import { parseOr400, sendError, uuidParam } from '../../services/feed-common';
import { adminReportActionSchema, adminReportsQuerySchema } from '../../contracts/feed';
import { adminListReports, adminResolveReport } from '../../services/moderation.service';

export const adminContentReportsRouter = Router();
adminContentReportsRouter.param('id', uuidParam);

// GET /api/admin/reports?status=open|resolved_removed|resolved_dismissed|all
adminContentReportsRouter.get('/', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const q = parseOr400(adminReportsQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await adminListReports(q));
  } catch (err) {
    sendError(res, err);
  }
});

// PATCH /api/admin/reports/:id { action: 'remove' | 'dismiss' } - resolves every open report on the same target
adminContentReportsRouter.patch('/:id', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const body = parseOr400(adminReportActionSchema, req.body, res);
    if (!body) return;
    res.json(await adminResolveReport(admin.userId, req.params['id']!, body.action, body.note));
  } catch (err) {
    sendError(res, err);
  }
});
