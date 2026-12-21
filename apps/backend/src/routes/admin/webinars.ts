import { Router } from 'express';
import { requireAdminUser } from '../../lib/require-admin';
import { parseOr400, sendError, uuidParam } from '../../services/feed-common';
import { adminWebinarActionSchema, adminWebinarsQuerySchema } from '../../contracts/webinars';
import { adminActOnWebinar, adminListWebinars } from '../../services/webinar.service';

export const adminWebinarsRouter = Router();
adminWebinarsRouter.param('id', uuidParam);

// GET /api/admin/webinars?status=published|draft|cancelled|all
adminWebinarsRouter.get('/', async (req, res) => {
  try {
    if (!(await requireAdminUser(req, res))) return;
    const q = parseOr400(adminWebinarsQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await adminListWebinars(q.status, q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

// PATCH /api/admin/webinars/:id { action: hide | unhide | cancel, reason? }
adminWebinarsRouter.patch('/:id', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const body = parseOr400(adminWebinarActionSchema, req.body, res);
    if (!body) return;
    res.json(await adminActOnWebinar(admin.userId, req.params['id']!, body.action, body.reason));
  } catch (err) {
    sendError(res, err);
  }
});
