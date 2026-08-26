import { Router } from 'express';
import { z } from 'zod';
import { requireAdminUser, requireOwnerUser } from '../../lib/require-admin';
import {
  listAdmins,
  promoteToAdmin,
  demoteAdmin,
  UserNotFoundError,
  CannotDemoteOwnerError,
} from '../../services/admin-users.service';

export const adminAdminsRouter = Router();

const listQuerySchema = z.object({
  search: z.string().max(200).optional(),
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/admin/admins — list current admins, owner first. Viewable by any admin.
adminAdminsRouter.get('/', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
    return;
  }

  try {
    const result = await listAdmins(queryParse.data);
    res.json(result);
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/admin/admins/:id/promote — grants admin access. Owner-only.
adminAdminsRouter.post('/:id/promote', async (req, res) => {
  const owner = await requireOwnerUser(req, res);
  if (!owner) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_user_id' });
    return;
  }

  try {
    const result = await promoteToAdmin(owner.userId, idParse.data);
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /api/admin/admins/:id/demote — revokes admin access. Owner-only; the
// owner account itself can never be demoted.
adminAdminsRouter.post('/:id/demote', async (req, res) => {
  const owner = await requireOwnerUser(req, res);
  if (!owner) return;

  const idParse = z.string().uuid().safeParse(req.params.id);
  if (!idParse.success) {
    res.status(400).json({ error: 'invalid_user_id' });
    return;
  }

  try {
    const result = await demoteAdmin(owner.userId, idParse.data);
    res.json(result);
  } catch (err) {
    if (err instanceof UserNotFoundError) {
      res.status(404).json({ error: 'user_not_found' });
      return;
    }
    if (err instanceof CannotDemoteOwnerError) {
      res.status(400).json({ error: 'cannot_demote_owner' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  }
});
