import { describe, expect, it, vi, beforeEach } from 'vitest';

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';
const OTHER_USER_UUID = '660e8400-e29b-41d4-a716-446655440001';
const ADMIN_UUID = '770e8400-e29b-41d4-a716-446655440002';
const TICKET_UUID = '880e8400-e29b-41d4-a716-446655440003';

function baseTicket(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: TICKET_UUID,
    raised_by: USER_UUID,
    title: 'Cannot join session',
    description: 'The join button does nothing.',
    attachment_key: null,
    status: 'open' as const,
    admin_notes: null,
    resolved_by: null,
    resolved_at: null,
    created_at: new Date('2026-07-01T00:00:00Z'),
    updated_at: new Date('2026-07-01T00:00:00Z'),
    ...overrides,
  };
}

// A thenable chain so `await db.select(...).from(...).where(...)` resolves to
// `rows` regardless of how many further chain methods (orderBy/limit/offset)
// are called on it — mirrors the real drizzle query builder's shape.
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    offset: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

const { mockGetDb, mockUploadPrivateObject, mockGetSignedReadUrl, mockIsPrivateGcsConfigured } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
  mockUploadPrivateObject: vi.fn(),
  mockGetSignedReadUrl: vi.fn(),
  mockIsPrivateGcsConfigured: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));
vi.mock('../../lib/gcs', () => ({
  uploadPrivateObject: mockUploadPrivateObject,
  getSignedReadUrl: mockGetSignedReadUrl,
  isPrivateGcsConfigured: mockIsPrivateGcsConfigured,
}));

import {
  raiseTicket,
  markInProgress,
  resolveTicket,
  getTicketAttachmentUrl,
  SupportTicketError,
} from '../support-ticket.service';

describe('raiseTicket — open-ticket quota guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a 6th ticket when 5 are already open/in-progress', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([{ openCount: 5 }])),
    });

    await expect(
      raiseTicket(USER_UUID, { title: 'Another issue', description: 'Details' }),
    ).rejects.toMatchObject({ code: 'too_many_open_tickets' });
  });

  it('succeeds when the caller has fewer than 5 open tickets', async () => {
    const insertValues = vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([baseTicket()]),
    });
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([{ openCount: 4 }])),
      insert: vi.fn().mockReturnValue({ values: insertValues }),
    });

    const result = await raiseTicket(USER_UUID, { title: 'Cannot join session', description: 'The join button does nothing.' });

    expect(result).toMatchObject({ id: TICKET_UUID, status: 'open', hasAttachment: false });
    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ raised_by: USER_UUID, status: 'open' }),
    );
  });

  it('rejects an unsupported attachment MIME type before touching storage', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([{ openCount: 0 }])),
    });

    await expect(
      raiseTicket(USER_UUID, {
        title: 'Ticket with a bad file',
        description: 'Details',
        attachment: { buffer: Buffer.from('x'), mimetype: 'application/zip' },
      }),
    ).rejects.toMatchObject({ code: 'unsupported_attachment_type' });
    expect(mockUploadPrivateObject).not.toHaveBeenCalled();
  });

  it('rejects an attachment when private GCS is not configured', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([{ openCount: 0 }])),
    });
    mockIsPrivateGcsConfigured.mockReturnValue(false);

    await expect(
      raiseTicket(USER_UUID, {
        title: 'Ticket with a screenshot',
        description: 'Details',
        attachment: { buffer: Buffer.from('x'), mimetype: 'image/png' },
      }),
    ).rejects.toMatchObject({ code: 'attachment_storage_not_configured' });
  });
});

describe('markInProgress — terminal-state guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws ticket_not_found for a missing ticket', async () => {
    mockGetDb.mockReturnValue({ select: vi.fn().mockReturnValue(selectChain([])) });

    await expect(markInProgress(TICKET_UUID, ADMIN_UUID)).rejects.toMatchObject({
      code: 'ticket_not_found',
    });
  });

  it('transitions a ticket from open to in_progress', async () => {
    const updateSet = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ status: 'open' })])),
      insert: vi.fn().mockReturnValue({ values: vi.fn().mockResolvedValue(undefined) }),
      update: vi.fn().mockReturnValue({ set: updateSet }),
    });

    await markInProgress(TICKET_UUID, ADMIN_UUID);

    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'in_progress' }));
  });

  it('rejects moving an already-in-progress ticket to in-progress again', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ status: 'in_progress' })])),
    });

    await expect(markInProgress(TICKET_UUID, ADMIN_UUID)).rejects.toMatchObject({
      code: 'invalid_ticket_transition',
    });
  });

  it('rejects moving a resolved ticket back to in-progress', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ status: 'resolved' })])),
    });

    await expect(markInProgress(TICKET_UUID, ADMIN_UUID)).rejects.toMatchObject({
      code: 'invalid_ticket_transition',
    });
  });
});

describe('resolveTicket — terminal-state guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws ticket_not_found for a missing ticket', async () => {
    mockGetDb.mockReturnValue({ select: vi.fn().mockReturnValue(selectChain([])) });

    await expect(resolveTicket(TICKET_UUID, ADMIN_UUID, 'Fixed.')).rejects.toMatchObject({
      code: 'ticket_not_found',
    });
  });

  it('resolves a ticket from open', async () => {
    const updateSet = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ status: 'open' })])),
      insert: vi.fn().mockReturnValue({ values: vi.fn().mockResolvedValue(undefined) }),
      update: vi.fn().mockReturnValue({ set: updateSet }),
    });

    await resolveTicket(TICKET_UUID, ADMIN_UUID, 'Fixed by restarting the join flow.');

    expect(updateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'resolved',
        admin_notes: 'Fixed by restarting the join flow.',
        resolved_by: ADMIN_UUID,
      }),
    );
  });

  it('resolves a ticket from in_progress', async () => {
    const updateSet = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ status: 'in_progress' })])),
      insert: vi.fn().mockReturnValue({ values: vi.fn().mockResolvedValue(undefined) }),
      update: vi.fn().mockReturnValue({ set: updateSet }),
    });

    await resolveTicket(TICKET_UUID, ADMIN_UUID, 'Fixed.');

    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'resolved' }));
  });

  it('rejects resolving an already-resolved ticket (idempotency guard)', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ status: 'resolved' })])),
    });

    await expect(resolveTicket(TICKET_UUID, ADMIN_UUID, 'Fixed again?')).rejects.toMatchObject({
      code: 'ticket_already_resolved',
    });
  });
});

describe('getTicketAttachmentUrl — ownership check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a signed URL for the ticket owner', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ attachment_key: 'support-tickets/abc.png' })])),
    });
    mockGetSignedReadUrl.mockResolvedValue('https://signed.example/abc.png');

    const url = await getTicketAttachmentUrl(TICKET_UUID, USER_UUID, false);

    expect(url).toBe('https://signed.example/abc.png');
    expect(mockGetSignedReadUrl).toHaveBeenCalledWith('support-tickets/abc.png', 15 * 60 * 1000);
  });

  it('returns a signed URL for an admin who is not the owner', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ attachment_key: 'support-tickets/abc.png' })])),
    });
    mockGetSignedReadUrl.mockResolvedValue('https://signed.example/abc.png');

    const url = await getTicketAttachmentUrl(TICKET_UUID, OTHER_USER_UUID, true);

    expect(url).toBe('https://signed.example/abc.png');
  });

  it('returns 404-mapped ticket_not_found for a stranger, not 403', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ attachment_key: 'support-tickets/abc.png' })])),
    });

    await expect(
      getTicketAttachmentUrl(TICKET_UUID, OTHER_USER_UUID, false),
    ).rejects.toMatchObject({ code: 'ticket_not_found' });
    expect(mockGetSignedReadUrl).not.toHaveBeenCalled();
  });

  it('throws no_attachment when the ticket has none', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([baseTicket({ attachment_key: null })])),
    });

    await expect(getTicketAttachmentUrl(TICKET_UUID, USER_UUID, false)).rejects.toMatchObject({
      code: 'no_attachment',
    });
  });
});

describe('SupportTicketError', () => {
  it('carries the error code as both message and .code', () => {
    const err = new SupportTicketError('too_many_open_tickets');
    expect(err.code).toBe('too_many_open_tickets');
    expect(err.message).toBe('too_many_open_tickets');
  });
});
