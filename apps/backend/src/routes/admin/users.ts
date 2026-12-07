import { Router } from 'express';
import { z } from 'zod';
import { requireAdminUser } from '../../lib/require-admin';
import {
  searchAdminUsers,
  suspendUser,
  restoreUser,
  setSandboxPurchasesAllowed,
  UserNotFoundError,
  CannotModerateSelfError,
  CannotSuspendAdminError,
  UserAlreadySuspendedError,
  UserNotSuspendedError,
} from '../../services/admin-users.service';

export const adminUsersRouter = Router();

const listQuerySchema = z.object({
  search:         z.string().max(200).optional(),
  user_type:      z.enum(['riser', 'lifter', 'both']).optional(),
  account_status: z.enum(['active', 'suspended', 'deleted']).optional(),
  page:           z.coerce.number().int().min(1).default(1),
  limit:          z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/admin/users — search all accounts by name/email/phone, filter by role/status
adminUsersRouter.get('/', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }
  const { search, user_type, account_status, page, limit } = queryParse.data;

  try {
    const result = await searchAdminUsers({
      search,
      userType: user_type,
      accountStatus: account_status,
      page,
      limit,
    });
    res.json(result);
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

const suspendBodySchema = z.object({
  reason: z.string().min(1).max(2000),
}).strict();

// POST /api/admin/users/:id/suspend — blocks all further authenticated actions
// (login/action gate only — existing sessions/payments/disputes are untouched)
adminUsersRouter.post('/:id/suspend', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;
  if (!admin.userId) {
    res.status(403).json({ error: 'admin_user_not_found' });
    return;
  }

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_user_id' });
    return;
  }

  const bodyParse = suspendBodySchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', issues: bodyParse.error.issues });
    return;
  }

  try {
    const result = await suspendUser(admin.userId, idParse.data, bodyParse.data.reason);
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    if (err instanceof CannotModerateSelfError) {
      res.status(400).json({ error: 'cannot_moderate_self' });
      return;
    }
    if (err instanceof CannotSuspendAdminError) {
      res.status(400).json({ error: 'cannot_suspend_admin' });
      return;
    }
    if (err instanceof UserAlreadySuspendedError) {
      res.status(409).json({ error: 'already_suspended' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/admin/users/:id/restore — restores a suspended account to active
adminUsersRouter.post('/:id/restore', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;
  if (!admin.userId) {
    res.status(403).json({ error: 'admin_user_not_found' });
    return;
  }

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_user_id' });
    return;
  }

  try {
    const result = await restoreUser(admin.userId, idParse.data);
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    if (err instanceof UserNotSuspendedError) {
      res.status(409).json({ error: 'not_suspended' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

const sandboxPurchasesBodySchema = z.object({
  allowed: z.boolean(),
}).strict();

// POST /api/admin/users/:id/sandbox-purchases — { allowed: boolean }
// Lets App Store / Google Play sandbox (test) purchases grant real entitlement
// on this one account (App Review demo account, internal QA). The user's plan
// is recomputed immediately; every change is audit-logged.
adminUsersRouter.post('/:id/sandbox-purchases', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;
  if (!admin.userId) {
    res.status(403).json({ error: 'admin_user_not_found' });
    return;
  }

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_user_id' });
    return;
  }

  const bodyParse = sandboxPurchasesBodySchema.safeParse(req.body ?? {});
  if (!bodyParse.success) {
    res.status(400).json({ error: 'validation_error', issues: bodyParse.error.issues });
    return;
  }

  try {
    const result = await setSandboxPurchasesAllowed(admin.userId, idParse.data, bodyParse.data.allowed);
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    if (err instanceof CannotModerateSelfError) {
      res.status(400).json({ error: 'cannot_moderate_self' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});
