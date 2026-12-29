import { config } from '@/config';
import { clerkBearer } from '@/lib/clerk-token';

// ==========================================
// Types (mirror docs/webinars-api.md)
// ==========================================

export type WebinarPhase = 'draft' | 'cancelled' | 'upcoming' | 'live' | 'ended';
export type VideoProvider = 'external' | 'lyftrr';

export interface WebinarHost {
  id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  experience?: string | null;
  industry?: string | null;
  bio?: string | null;
  skills?: string[];
}

export interface WebinarView {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  status: 'draft' | 'published' | 'cancelled';
  phase: WebinarPhase;
  price_paise: number;
  is_free: boolean;
  capacity: number | null;
  seats_left: number | null;
  registered_count: number;
  attended_count: number;
  allow_external: boolean;
  /** 'lyftrr' = built-in video room on Lyftrr; 'external' = host's own meeting link. */
  video_provider: VideoProvider;
  hidden: boolean;
  has_recording: boolean;
  recording_url: string | null;
  cancelled_reason: string | null;
  host: WebinarHost;
  tags: Array<{ tag: string; skill_key: string | null }>;
  viewer: {
    is_host: boolean;
    registered: boolean;
    attended: boolean;
    can_join: boolean;
    join_opens_at: string;
  };
}

export interface HostWebinarView extends WebinarView {
  join_url: string | null;
}

export interface WebinarListResponse {
  items: WebinarView[];
  next_cursor: string | null;
}

export interface RegistrationResult {
  registration: { id: string; status: string; join_token: string; is_guest: boolean };
  webinar: WebinarView;
}

export interface GuestRegistrationView {
  registration: { id: string; name: string; status: string; attended: boolean };
  webinar: WebinarView;
  can_join: boolean;
}

export interface Registrant {
  id: string;
  name: string;
  email: string;
  status: 'registered' | 'cancelled';
  is_guest: boolean;
  source: string | null;
  attended_at: string | null;
  registered_at: string;
}

export interface WebinarInput {
  title: string;
  description: string;
  starts_at: string;
  duration_minutes: number;
  capacity?: number | undefined;
  join_url?: string | undefined;
  video_provider: VideoProvider;
  allow_external: boolean;
  tags: string[];
}

// ==========================================
// Errors
// ==========================================

export class WebinarApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'WebinarApiError';
  }
}

/** Plain-language text for every code the server can answer with. */
const MESSAGES: Record<string, string> = {
  unauthorized: 'Please sign in to continue.',
  login_required: 'The host only allows signed-in members to register. Please sign in.',
  hosting_lifters_only: 'Only Lifters can host webinars. As a Riser you can register for and watch any webinar.',
  hosting_requires_verification: 'Hosting webinars opens once your Lifter profile is verified.',
  webinar_full: 'This webinar is full.',
  webinar_ended: 'This webinar has already ended.',
  webinar_cancelled: 'This webinar was cancelled.',
  webinar_not_found: 'We could not find this webinar.',
  not_registered: 'You are not registered for this webinar.',
  registration_not_found: 'We could not find that registration.',
  join_link_not_set: 'The host has not added the join link yet.',
  join_not_open: 'The join link opens shortly before the start time.',
  name_and_email_required: 'Please enter your name and email.',
  invalid_start_time: 'Pick a start time at least 15 minutes from now.',
  join_url_required: 'Add the join link (Zoom, Google Meet, etc.) before publishing.',
  paid_webinars_unavailable: 'Paid webinars are not available yet. Webinars are free for now.',
  price_locked_after_publish: 'The price cannot be changed after publishing.',
  capacity_below_registered: 'Capacity cannot be lower than the number of people already registered.',
  too_many_upcoming_webinars: 'You have reached the limit of upcoming webinars. Wait for one to finish or cancel one.',
  feed_restricted: 'Your account is currently restricted for violating community guidelines.',
  blocked_link: 'One of your links is not allowed (shortened or blocked link).',
  slug_unavailable: 'Could not create a public link. Please try again.',
  rate_limited: 'Too many attempts. Please wait a little and try again.',
  teams_unavailable: 'Teams links are not set up yet. Paste a meeting link instead.',
  teams_link_failed: 'Could not create the Teams meeting. Please try again, or paste a meeting link instead.',
  start_in_past: 'Pick a start time in the future first.',
  lyftrr_video_unavailable: 'Built-in Lyftrr video is not set up yet. Use a meeting link instead.',
  video_room_failed: 'Could not open the webinar room. Please try again in a moment.',
  not_a_lyftrr_webinar: 'This webinar uses an external meeting link.',
  host_email_missing: 'Your account has no email address, so we cannot send you the Teams invite.',
};

export function webinarErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof WebinarApiError) {
    if (err.status === 429 && !err.code) return MESSAGES['rate_limited']!;
    return (err.code && MESSAGES[err.code]) || (err.status < 500 && err.message ? err.message : fallback);
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

// ==========================================
// Client helpers
// ==========================================

const base = () => `${config.NEXT_PUBLIC_API_URL}/api/webinars`;

/** Sends the Clerk token when there is one, so public pages also know who is looking (registered / host). */
async function viewerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let token: string | null = null;
  try {
    token = await clerkBearer();
  } catch {
    token = null;
  }
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return fetch(url, { ...init, headers, cache: 'no-store' });
}

async function parse<T>(res: Response): Promise<T> {
  let json: Record<string, unknown> | null = null;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const code = typeof json?.['error'] === 'string' ? (json['error'] as string) : undefined;
    throw new WebinarApiError(code ?? `Request failed (${res.status})`, res.status, code, json ?? undefined);
  }
  return json as unknown as T;
}

const jsonBody = (v: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(v ?? {}) });

// ==========================================
// Public / member endpoints
// ==========================================

export async function listWebinars(params: { phase: 'upcoming' | 'past'; q?: string; tag?: string; cursor?: string | null; limit?: number }): Promise<WebinarListResponse> {
  const q = new URLSearchParams({ phase: params.phase, limit: String(params.limit ?? 12) });
  if (params.q) q.set('q', params.q);
  if (params.tag) q.set('tag', params.tag);
  if (params.cursor) q.set('cursor', params.cursor);
  return parse(await viewerFetch(`${base()}?${q.toString()}`));
}

export async function getWebinarBySlug(slug: string): Promise<WebinarView> {
  return parse(await viewerFetch(`${base()}/s/${encodeURIComponent(slug)}`));
}

export function calendarUrl(slug: string): string {
  return `${base()}/s/${encodeURIComponent(slug)}/calendar.ics`;
}

export async function registerForWebinar(id: string, body: { name?: string; email?: string; ref?: string } = {}): Promise<RegistrationResult> {
  return parse(await viewerFetch(`${base()}/${id}/register`, jsonBody(body)));
}

export async function unregisterFromWebinar(id: string, token?: string): Promise<{ cancelled: boolean }> {
  return parse(await viewerFetch(`${base()}/${id}/unregister`, jsonBody(token ? { token } : {})));
}

export async function joinWebinar(id: string, token?: string): Promise<{ join_url: string }> {
  return parse(await viewerFetch(`${base()}/${id}/join`, jsonBody(token ? { token } : {})));
}

/**
 * Sends the person to wherever the webinar happens: built-in webinars answer
 * with a Lyftrr path ("/webinars/room/…") opened in this tab; external links
 * (Zoom, Meet, Teams) open in a new tab.
 */
export function openJoinTarget(joinUrl: string): void {
  if (joinUrl.startsWith('/')) window.location.assign(joinUrl);
  else window.open(joinUrl, '_blank', 'noopener,noreferrer');
}

export interface WebinarRoomPass {
  auth_token: string;
  role: 'host' | 'attendee';
  user_name: string;
  webinar: { id: string; title: string; slug: string | null; starts_at: string; ends_at: string; host_name: string };
}

/** 100ms pass for the built-in room (host, signed-in registrant, or guest with their private token). */
export async function getWebinarRoomPass(id: string, token?: string): Promise<WebinarRoomPass> {
  return parse(await viewerFetch(`${base()}/${id}/room`, jsonBody(token ? { token } : {})));
}

export async function getGuestRegistration(token: string): Promise<GuestRegistrationView> {
  return parse(await viewerFetch(`${base()}/registration/${encodeURIComponent(token)}`));
}

// ==========================================
// People to connect with (signed-in)
// ==========================================

export interface NetworkPerson {
  id: string;
  name: string;
  avatar_url: string | null;
  current_role: string | null;
  current_company: string | null;
  industry: string | null;
  years_experience: string | null;
  bio: string | null;
  skills: string[];
  shared_skills: string[];
  same_industry: boolean;
  shared_target_role: string | null;
  connections_count: number;
  match_score: number;
  connect_status: 'none' | 'pending_sent' | 'pending_received';
  can_connect: boolean;
  has_lifter_profile: boolean;
  webinar: {
    kind: 'registered_for_yours' | 'your_host' | 'co_attendee' | 'upcoming_host';
    webinar_title: string;
    webinar_slug: string | null;
  } | null;
}

export interface WebinarPeople {
  webinar_people: NetworkPerson[];
  journey_people: NetworkPerson[];
}

export async function fetchWebinarPeople(limit = 9): Promise<WebinarPeople> {
  return parse(await viewerFetch(`${base()}/people?limit=${limit}`));
}

// ==========================================
// Hosting
// ==========================================

export async function fetchHostPermission(): Promise<{
  can_host: boolean;
  reason: string | null;
  teams_link_available?: boolean;
  lyftrr_video_available?: boolean;
}> {
  return parse(await viewerFetch(`${base()}/permissions`));
}

/** Creates a Teams meeting for the webinar being set up; the host gets a calendar invite as a required attendee. */
export async function generateTeamsLink(input: { title: string; starts_at: string; duration_minutes: number }): Promise<{ join_url: string; invited_email: string }> {
  return parse(await viewerFetch(`${base()}/teams-link`, jsonBody(input)));
}

export async function listMyWebinars(role: 'hosting' | 'registered'): Promise<{ items: WebinarView[] }> {
  return parse(await viewerFetch(`${base()}/mine?role=${role}`));
}

export async function createWebinar(input: WebinarInput): Promise<HostWebinarView> {
  return parse(await viewerFetch(base(), jsonBody({ ...input, price_paise: 0 })));
}

export async function getHostWebinar(id: string): Promise<HostWebinarView> {
  return parse(await viewerFetch(`${base()}/${id}`));
}

export interface WebinarPatch {
  title?: string;
  description?: string;
  starts_at?: string;
  duration_minutes?: number;
  allow_external?: boolean;
  tags?: string[];
  capacity?: number | null;
  join_url?: string | null;
  video_provider?: VideoProvider;
  recording_url?: string | null;
}

export async function updateWebinar(id: string, patch: WebinarPatch): Promise<WebinarView> {
  return parse(await viewerFetch(`${base()}/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }));
}

export async function publishWebinar(id: string): Promise<WebinarView> {
  return parse(await viewerFetch(`${base()}/${id}/publish`, jsonBody({})));
}

export async function cancelWebinar(id: string, reason: string): Promise<{ id: string; status: string }> {
  return parse(await viewerFetch(`${base()}/${id}/cancel`, jsonBody({ reason })));
}

export async function listRegistrants(id: string): Promise<{ items: Registrant[] }> {
  return parse(await viewerFetch(`${base()}/${id}/registrants`));
}

// ==========================================
// Server-side (SSR metadata for share previews) - no cookies, no token
// ==========================================

export async function fetchPublicWebinar(slug: string): Promise<WebinarView> {
  const res = await fetch(`${base()}/s/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
  return parse(res);
}
