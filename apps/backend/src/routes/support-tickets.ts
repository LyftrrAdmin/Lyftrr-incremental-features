import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES } from '@lyftrr/constants';
import { authenticateTrajectoryRequest } from '../middleware/trajectory-auth';
import { checkIsAdmin } from '../lib/require-admin';
import { createRateLimitMiddleware } from '../middleware/rate-limit';
import { sendValidationError } from '../lib/api-errors';
import {
  createSupportTicketRequestSchema,
  supportTicketResponseSchema,
  supportTicketListResponseSchema,
  attachmentUrlResponseSchema,
} from '../contracts/support-tickets';
import { raiseTicket, listMyTickets, getTicketAttachmentUrl, SupportTicketError } from '../services/support-ticket.service';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

const SUPPORT_TICKET_ERROR_STATUS: Record<string, number> = {
  too_many_open_tickets: 409,
  unsupported_attachment_type: 400,
  attachment_storage_not_configured: 503,
  ticket_not_found: 404,
  no_attachment: 404,
};

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const supportTicketsRouter = Router();

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES, files: 1 },
});

// POST /api/support-tickets — multipart, field "attachment" (optional). Available
// to any authenticated Riser or Lifter — this page is reachable by both user types.
supportTicketsRouter.post('/', createRateLimitMiddleware('support-tickets'), (req, res) => {
  attachmentUpload.single('attachment')(req, res, (uploadErr) => {
    void (async () => {
      if (uploadErr) {
        const code =
          uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'file_too_large'
            : 'upload_failed';
        res.status(400).json({ error: code });
        return;
      }

      const ctx = await authOr401(req, res);
      if (!ctx) return;

      const parsed = createSupportTicketRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        sendValidationError(res, 'invalid_body', parsed.error.flatten());
        return;
      }

      try {
        const ticket = await raiseTicket(ctx.userId, {
          title: parsed.data.title,
          description: parsed.data.description,
          attachment: req.file ? { buffer: req.file.buffer, mimetype: req.file.mimetype } : null,
        });
        const validated = supportTicketResponseSchema.safeParse(ticket);
        if (!validated.success) {
          res.status(500).json({ error: 'invalid_response' });
          return;
        }
        res.status(201).json(validated.data);
      } catch (err) {
        if (err instanceof SupportTicketError) {
          res.status(SUPPORT_TICKET_ERROR_STATUS[err.code] ?? 500).json({ error: err.code });
          return;
        }
        throw err;
      }
    })().catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
    });
  });
});

// GET /api/support-tickets — the caller's own tickets, paginated.
supportTicketsRouter.get('/', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  const queryParse = listQuerySchema.safeParse(req.query);
  if (!queryParse.success) {
    sendValidationError(res, 'invalid_query', queryParse.error.flatten());
    return;
  }
  const { page, limit } = queryParse.data;

  const { tickets, total } = await listMyTickets(ctx.userId, { page, limit });
  const body = { tickets, total, page, limit, total_pages: Math.ceil(total / limit) };
  const validated = supportTicketListResponseSchema.safeParse(body);
  if (!validated.success) {
    res.status(500).json({ error: 'invalid_response' });
    return;
  }
  res.json(validated.data);
}));

// GET /api/support-tickets/:id/attachment-url — owner or admin only; 404 for
// anyone else, to avoid confirming that a given ticket id exists.
supportTicketsRouter.get('/:id/attachment-url', asyncRoute(async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;

  try {
    const isAdmin = await checkIsAdmin(req);
    const url = await getTicketAttachmentUrl(req.params['id'] as string, ctx.userId, isAdmin);
    const validated = attachmentUrlResponseSchema.safeParse({ url });
    if (!validated.success) {
      res.status(500).json({ error: 'invalid_response' });
      return;
    }
    res.json(validated.data);
  } catch (err) {
    if (err instanceof SupportTicketError) {
      res.status(SUPPORT_TICKET_ERROR_STATUS[err.code] ?? 500).json({ error: err.code });
      return;
    }
    throw err;
  }
}));
