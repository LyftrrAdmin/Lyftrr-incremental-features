import crypto from 'crypto';
import { and, desc, eq, count, inArray, or, ilike } from 'drizzle-orm';
import { getDb } from '../db';
import { supportTickets, auditLogs, users } from '../db/schema';
import { uploadPrivateObject, getSignedReadUrl, isPrivateGcsConfigured } from '../lib/gcs';
import type {
  SupportTicketResponse,
  AdminSupportTicketResponse,
  SupportTicketStatus,
} from '../contracts/support-tickets';

// A caller with 5 tickets already open/in-progress must resolve or wait before
// raising another — prevents unbounded queue growth from a single bad actor.
const MAX_OPEN_TICKETS_PER_USER = 5;
const OPEN_STATUSES: SupportTicketStatus[] = ['open', 'in_progress'];

const ATTACHMENT_URL_TTL_MS = 15 * 60 * 1000;

const ATTACHMENT_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

type SupportTicketRow = typeof supportTickets.$inferSelect;

// ── Audit helper — mirrors services/session-payment.ts's local audit() ─────

async function audit(
  action: typeof auditLogs.$inferInsert['action'],
  entityId: string,
  actorUserId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  const db = getDb();
  await db.insert(auditLogs).values({
    actor_user_id: actorUserId ?? undefined,
    action,
    entity_type: 'support_ticket',
    entity_id: entityId as `${string}-${string}-${string}-${string}-${string}`,
    metadata,
  });
}

function toResponse(row: SupportTicketRow): SupportTicketResponse {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    hasAttachment: Boolean(row.attachment_key),
    adminNotes: row.admin_notes,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    resolvedAt: row.resolved_at?.toISOString() ?? null,
  };
}

export class SupportTicketError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'SupportTicketError';
  }
}

// ── 1. Raise a ticket ────────────────────────────────────────────────────────

export async function raiseTicket(
  userId: string,
  input: {
    title: string;
    description: string;
    attachment?: { buffer: Buffer; mimetype: string } | null;
  },
): Promise<SupportTicketResponse> {
  const db = getDb();

  const [{ openCount }] = await db
    .select({ openCount: count() })
    .from(supportTickets)
    .where(and(eq(supportTickets.raised_by, userId), inArray(supportTickets.status, OPEN_STATUSES)));

  if (openCount >= MAX_OPEN_TICKETS_PER_USER) {
    throw new SupportTicketError('too_many_open_tickets');
  }

  let attachmentKey: string | undefined;
  if (input.attachment) {
    const ext = ATTACHMENT_MIME_EXT[input.attachment.mimetype];
    if (!ext) throw new SupportTicketError('unsupported_attachment_type');
    if (!isPrivateGcsConfigured()) throw new SupportTicketError('attachment_storage_not_configured');

    attachmentKey = `support-tickets/${crypto.randomUUID()}.${ext}`;
    await uploadPrivateObject({
      key: attachmentKey,
      buffer: input.attachment.buffer,
      contentType: input.attachment.mimetype,
    });
  }

  const [row] = await db
    .insert(supportTickets)
    .values({
      raised_by: userId,
      title: input.title,
      description: input.description,
      attachment_key: attachmentKey,
      status: 'open',
    })
    .returning();

  await audit('SUPPORT_TICKET_RAISED', row.id, userId, { title: input.title });

  return toResponse(row);
}

// ── 2. List my tickets ──────────────────────────────────────────────────────

export async function listMyTickets(
  userId: string,
  { page, limit }: { page: number; limit: number },
): Promise<{ tickets: SupportTicketResponse[]; total: number }> {
  const db = getDb();
  const offset = (page - 1) * limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(supportTickets).where(eq(supportTickets.raised_by, userId)),
    db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.raised_by, userId))
      .orderBy(desc(supportTickets.created_at))
      .limit(limit)
      .offset(offset),
  ]);

  return { tickets: rows.map(toResponse), total: countResult[0]?.total ?? 0 };
}

// ── 3. Attachment signed URL (owner or admin only) ──────────────────────────

export async function getTicketAttachmentUrl(
  ticketId: string,
  requesterUserId: string,
  isAdmin: boolean,
): Promise<string> {
  const db = getDb();
  const [row] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);

  // 404, not 403, for a non-owner non-admin — do not confirm the ticket exists.
  if (!row || (!isAdmin && row.raised_by !== requesterUserId)) {
    throw new SupportTicketError('ticket_not_found');
  }
  if (!row.attachment_key) throw new SupportTicketError('no_attachment');

  return getSignedReadUrl(row.attachment_key, ATTACHMENT_URL_TTL_MS);
}

// ── 4. Admin: list all tickets ──────────────────────────────────────────────

export async function listAllTickets({
  status,
  search,
  page,
  limit,
}: {
  status?: SupportTicketStatus;
  search?: string;
  page: number;
  limit: number;
}): Promise<{ tickets: AdminSupportTicketResponse[]; total: number }> {
  const db = getDb();
  const offset = (page - 1) * limit;
  const statusWhere = status ? eq(supportTickets.status, status) : undefined;
  const searchWhere = search
    ? or(
        ilike(supportTickets.title, `%${search}%`),
        ilike(supportTickets.description, `%${search}%`),
        ilike(users.name, `%${search}%`),
        ilike(users.email, `%${search}%`),
      )
    : undefined;
  const where = and(statusWhere, searchWhere);

  const [countResult, rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.raised_by))
      .where(where),
    db
      .select({
        ticket: supportTickets,
        raiserId: users.id,
        raiserName: users.name,
        raiserEmail: users.email,
      })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.raised_by))
      .where(where)
      .orderBy(desc(supportTickets.created_at))
      .limit(limit)
      .offset(offset),
  ]);

  const tickets: AdminSupportTicketResponse[] = rows.map((r) => ({
    ...toResponse(r.ticket),
    raisedBy: { id: r.raiserId, name: r.raiserName, email: r.raiserEmail },
  }));

  return { tickets, total: countResult[0]?.total ?? 0 };
}

export async function getTicketForAdmin(ticketId: string): Promise<AdminSupportTicketResponse | null> {
  const db = getDb();
  const [row] = await db
    .select({
      ticket: supportTickets,
      raiserId: users.id,
      raiserName: users.name,
      raiserEmail: users.email,
    })
    .from(supportTickets)
    .innerJoin(users, eq(users.id, supportTickets.raised_by))
    .where(eq(supportTickets.id, ticketId))
    .limit(1);

  if (!row) return null;
  return { ...toResponse(row.ticket), raisedBy: { id: row.raiserId, name: row.raiserName, email: row.raiserEmail } };
}

// ── 5. Admin: move to in-progress ───────────────────────────────────────────

export async function markInProgress(ticketId: string, adminUserId: string): Promise<void> {
  const db = getDb();
  const [row] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);

  if (!row) throw new SupportTicketError('ticket_not_found');
  if (row.status !== 'open') throw new SupportTicketError('invalid_ticket_transition');

  await db
    .update(supportTickets)
    .set({ status: 'in_progress', updated_at: new Date() })
    .where(eq(supportTickets.id, ticketId));

  await audit('SUPPORT_TICKET_STATUS_CHANGED', ticketId, adminUserId, {
    from_status: 'open',
    to_status: 'in_progress',
  });
}

// ── 6. Admin: resolve (terminal) ────────────────────────────────────────────

export async function resolveTicket(
  ticketId: string,
  adminUserId: string,
  adminNotes: string,
): Promise<void> {
  const db = getDb();
  const [row] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);

  if (!row) throw new SupportTicketError('ticket_not_found');
  if (row.status === 'resolved') throw new SupportTicketError('ticket_already_resolved');

  await db
    .update(supportTickets)
    .set({
      status: 'resolved',
      admin_notes: adminNotes,
      resolved_by: adminUserId,
      resolved_at: new Date(),
      updated_at: new Date(),
    })
    .where(eq(supportTickets.id, ticketId));

  await audit('SUPPORT_TICKET_RESOLVED', ticketId, adminUserId, {
    from_status: row.status,
    to_status: 'resolved',
  });
}
