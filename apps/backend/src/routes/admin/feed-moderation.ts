import { Router } from 'express';
import { requireAdminUser } from '../../lib/require-admin';
import { parseOr400, sendError, uuidParam } from '../../services/feed-common';
import {
  adminBlockedDomainSchema, adminCreateRestrictionSchema, adminHiddenActionSchema, adminHiddenQuerySchema, adminRestrictionsQuerySchema,
} from '../../contracts/feed';
import {
  adminAddBlockedDomain, adminCreateRestriction, adminFeedStats, adminLiftRestriction, adminListBlockedDomains, adminListRestrictions,
  adminListSystemHidden, adminRemoveBlockedDomain, adminResolveSystemHidden,
} from '../../services/feed-admin.service';

export const adminFeedModerationRouter = Router();
adminFeedModerationRouter.param('id', uuidParam);

// Every route here is admin-only. requireAdminUser answers 401/403 itself and returns null.
adminFeedModerationRouter.get('/stats', async (req, res) => {
  try {
    if (!(await requireAdminUser(req, res))) return;
    res.json(await adminFeedStats());
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.get('/restrictions', async (req, res) => {
  try {
    if (!(await requireAdminUser(req, res))) return;
    const q = parseOr400(adminRestrictionsQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await adminListRestrictions(q.active === 'true', q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.post('/restrictions', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const body = parseOr400(adminCreateRestrictionSchema, req.body, res);
    if (!body) return;
    res.status(201).json(await adminCreateRestriction(admin.userId, body));
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.delete('/restrictions/:id', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    res.json(await adminLiftRestriction(admin.userId, req.params['id']!));
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.get('/blocked-domains', async (req, res) => {
  try {
    if (!(await requireAdminUser(req, res))) return;
    res.json(await adminListBlockedDomains());
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.post('/blocked-domains', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const body = parseOr400(adminBlockedDomainSchema, req.body, res);
    if (!body) return;
    res.status(201).json(await adminAddBlockedDomain(admin.userId, body.domain, body.reason));
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.delete('/blocked-domains/:domain', async (req, res) => {
  try {
    if (!(await requireAdminUser(req, res))) return;
    res.json(await adminRemoveBlockedDomain(req.params['domain'] ?? ''));
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.get('/hidden', async (req, res) => {
  try {
    if (!(await requireAdminUser(req, res))) return;
    const q = parseOr400(adminHiddenQuerySchema, req.query, res, 'query');
    if (!q) return;
    res.json(await adminListSystemHidden(q.limit));
  } catch (err) {
    sendError(res, err);
  }
});

adminFeedModerationRouter.patch('/hidden/:id', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const body = parseOr400(adminHiddenActionSchema, req.body, res);
    if (!body) return;
    res.json(await adminResolveSystemHidden(admin.userId, req.params['id']!, body.action, body.note));
  } catch (err) {
    sendError(res, err);
  }
});
