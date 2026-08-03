import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAdminUser } from '../../lib/require-admin';
import { sendValidationError } from '../../lib/api-errors';
import {
  supportTicketStatusSchema,
  resolveSupportTicketRequestSchema,
  adminSupportTicketResponseSchema,
  adminSupportTicketListResponseSchema,
} from '../../contracts/support-tickets';
import {
  listAllTickets,
  getTicketForAdmin,
  markInProgress,
  resolveTicket,
  SupportTicketError,
} from '../../services/support-ticket.service';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

const SUPPORT_TICKET_ERROR_STATUS: Record<string, number> = {
  ticket_not_found: 404,
  invalid_ticket_transition: 409,
  ticket_already_resolved: 409,
};

const listQuerySchema = z.object({
  status: supportTicketStatusSchema.optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminSupportTicketsRouter = Router();

// GET /api/admin/support-tickets — paginated, optional ?status= filter.
adminSupportTicketsRouter.get('/', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    sendValidationError(res, 'invalid_query', queryParse.error.flatten());
    return;
  }
  const { status, search, page, limit } = queryParse.data;

  const { tickets, total } = await listAllTickets({ status, search, page, limit });
  const body = { tickets, total, page, limit, total_pages: Math.ceil(total / limit) };
  const validated = adminSupportTicketListResponseSchema.safeParse(body);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.json(validated.data);
}));

// GET /api/admin/support-tickets/:id — single-record fetch, used by the admin
// drawer's deep-link fallback when the target isn't on the currently-loaded page.
adminSupportTicketsRouter.get('/:id', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const ticket = await getTicketForAdmin(req.params['id'] as string);
  if (!ticket) {
    res.status(404).json({ error: 'ticket_not_found' });
    return;
  }
  const validated = adminSupportTicketResponseSchema.safeParse(ticket);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.json(validated.data);
}));

// PATCH /api/admin/support-tickets/:id/in-progress — only valid from 'open'.
adminSupportTicketsRouter.patch('/:id/in-progress', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;
  if (!admin.userId) {
    res.status(403).json({ error: 'admin_user_not_found' });
    return;
  }

  try {
    await markInProgress(req.params['id'] as string, admin.userId);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof SupportTicketError) {
      res.status(SUPPORT_TICKET_ERROR_STATUS[err.code] ?? 500).json({ error: err.code });
      return;
    }
    throw err;
  }
}));

// PATCH /api/admin/support-tickets/:id/resolve — terminal; admin_notes required
// for accountability on every resolution.
adminSupportTicketsRouter.patch('/:id/resolve', asyncRoute(async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const parsed = resolveSupportTicketRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }
  if (!admin.userId) {
    res.status(403).json({ error: 'admin_user_not_found' });
    return;
  }

  try {
    await resolveTicket(req.params['id'] as string, admin.userId, parsed.data.admin_notes);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof SupportTicketError) {
      res.status(SUPPORT_TICKET_ERROR_STATUS[err.code] ?? 500).json({ error: err.code });
      return;
    }
    throw err;
  }
}));
