import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

export interface SupportTicket {
  id: string;
  title: string;
  description: string;
  status: SupportTicketStatus;
  hasAttachment: boolean;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface AdminSupportTicket extends SupportTicket {
  raisedBy: { id: string; name: string; email: string };
}

export interface SupportTicketListResponse {
  tickets: SupportTicket[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface AdminSupportTicketListResponse {
  tickets: AdminSupportTicket[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? fallback);
}

/** Raises a support ticket. `attachment` is optional; omit it to skip the upload entirely. */
export async function createSupportTicket(
  input: { title: string; description: string; attachment?: File | null },
  signal?: AbortSignal,
): Promise<SupportTicket> {
  const formData = new FormData();
  formData.append('title', input.title);
  formData.append('description', input.description);
  if (input.attachment) formData.append('attachment', input.attachment);

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/support-tickets`, {
    method: 'POST',
    body: formData,
    signal,
  });
  if (!res.ok) await throwApiError(res, `create_ticket_${res.status}`);
  return res.json() as Promise<SupportTicket>;
}

export async function fetchMyTickets(
  query: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<SupportTicketListResponse> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 10));
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/support-tickets?${params.toString()}`, { signal });
  if (!res.ok) await throwApiError(res, `list_tickets_${res.status}`);
  return res.json() as Promise<SupportTicketListResponse>;
}

/** Returns a short-lived signed URL for the ticket's attachment. 404 if there is none, or the caller isn't the owner/an admin. */
export async function fetchAttachmentUrl(ticketId: string, signal?: AbortSignal): Promise<string> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/support-tickets/${encodeURIComponent(ticketId)}/attachment-url`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `attachment_url_${res.status}`);
  const body = (await res.json()) as { url: string };
  return body.url;
}

// ── Admin ────────────────────────────────────────────────────────────────────

export async function fetchAllTickets(
  query: { status?: SupportTicketStatus; search?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AdminSupportTicketListResponse> {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.search) params.set('search', query.search);
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 10));
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/support-tickets?${params.toString()}`, { signal });
  if (!res.ok) await throwApiError(res, `admin_list_tickets_${res.status}`);
  return res.json() as Promise<AdminSupportTicketListResponse>;
}

export async function fetchTicketForAdmin(ticketId: string, signal?: AbortSignal): Promise<AdminSupportTicket> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/admin/support-tickets/${encodeURIComponent(ticketId)}`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `admin_ticket_${res.status}`);
  return res.json() as Promise<AdminSupportTicket>;
}

export async function markTicketInProgress(ticketId: string): Promise<void> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/admin/support-tickets/${encodeURIComponent(ticketId)}/in-progress`,
    { method: 'PATCH' },
  );
  if (!res.ok) await throwApiError(res, `mark_in_progress_${res.status}`);
}

export async function resolveSupportTicket(ticketId: string, adminNotes: string): Promise<void> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/admin/support-tickets/${encodeURIComponent(ticketId)}/resolve`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_notes: adminNotes }),
    },
  );
  if (!res.ok) await throwApiError(res, `resolve_ticket_${res.status}`);
}
