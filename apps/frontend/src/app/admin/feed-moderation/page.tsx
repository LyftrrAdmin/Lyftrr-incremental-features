'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

// ── types (mirror docs/feed-api.md, admin section) ─────────────────────────

type Tab = 'reports' | 'flagged' | 'restrictions' | 'links' | 'webinars';
type ReportStatus = 'open' | 'resolved_removed' | 'resolved_dismissed';

interface AuthorSignals {
  id: string;
  name: string;
  account_created_at: string;
  account_status: string;
  removed_posts?: number;
  open_reports?: number;
  restricted?: boolean;
}
interface ReportItem {
  id: string;
  status: ReportStatus;
  reason: string;
  details: string | null;
  created_at: string;
  total_reports: number;
  reporter: { id: string; name: string };
  target: { type: 'post' | 'comment'; id: string; kind: string; hidden: boolean; snippet: string | null; author: AuthorSignals | null };
}
interface FlaggedItem {
  id: string;
  kind: string;
  title: string | null;
  snippet: string | null;
  hidden_at: string;
  author: AuthorSignals;
}
interface Restriction {
  id: string;
  user: { id: string; name: string };
  kind: 'muted' | 'no_links';
  reason: string;
  expires_at: string | null;
  created_at: string;
  lifted_at: string | null;
}
interface Stats {
  open_reports: number;
  system_hidden: number;
  active_restrictions: number;
  blocked_domains: number;
}
interface AdminWebinar {
  id: string;
  slug: string | null;
  title: string;
  status: string;
  phase: string;
  hidden: boolean;
  starts_at: string;
  registered_count: number;
  host: { id: string; name: string };
}
interface BlockedDomains {
  built_in: string[];
  items: Array<{ domain: string; reason: string | null; created_at: string }>;
}
type RestrictInput = { kind: 'muted' | 'no_links'; days: number | undefined; reason: string };

const ERROR_TEXT: Record<string, string> = {
  report_already_resolved: 'Someone already resolved this report.',
  restriction_already_active: 'This user already has that restriction.',
  cannot_restrict_admin: 'Admins cannot be restricted.',
  cannot_suspend_admin: 'Admin accounts cannot be suspended.',
  already_suspended: 'This account is already suspended.',
  domain_already_blocked: 'That domain is already blocked.',
  invalid_domain: 'Enter a valid domain, for example spam-site.com.',
  hidden_post_not_found: 'This item was already reviewed.',
  restriction_not_found: 'This restriction was already lifted.',
  domain_not_found: 'That domain is not in the list.',
};

const REASON_LABEL: Record<string, string> = {
  spam: 'Spam',
  harassment: 'Harassment',
  misinformation: 'Misinformation',
  inappropriate: 'Inappropriate',
  off_topic: 'Off topic',
  other: 'Other',
};

const card = 'rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5 sm:px-5';
const btnBase =
  'rounded-[10px] px-3.5 py-2 font-outfit text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40';
const btnGhost = `${btnBase} border border-dash-input-border text-dash-text-body hover:border-brand-cyan`;
const btnDanger = `${btnBase} bg-dash-badge-red text-white hover:opacity-90`;
const btnPrimary = `${btnBase} bg-dash-success-green text-black hover:opacity-90`;
const inputCls =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder';

function ageDays(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}
function when(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// ── small shared pieces ────────────────────────────────────────────────────

function Badge({ children, tone }: { children: ReactNode; tone: 'red' | 'gold' | 'green' | 'grey' }) {
  const t = {
    red: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
    gold: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
    green: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
    grey: 'bg-white/5 text-dash-text-quiet border-white/10',
  }[tone];
  return (
    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${t}`}>{children}</span>
  );
}

function AuthorLine({ a }: { a: AuthorSignals }) {
  const days = ageDays(a.account_created_at);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-outfit text-xs text-dash-text-quiet">
      <span>
        By <span className="font-semibold text-dash-text-body">{a.name}</span>
      </span>
      <span>· account {days === 0 ? 'created today' : `${days} day${days === 1 ? '' : 's'} old`}</span>
      {days < 3 && <Badge tone="gold">New account</Badge>}
      {a.account_status === 'suspended' && <Badge tone="red">Suspended</Badge>}
      {a.restricted && <Badge tone="red">Restricted</Badge>}
      {(a.removed_posts ?? 0) > 0 && <Badge tone="red">{a.removed_posts} removed before</Badge>}
      {(a.open_reports ?? 0) > 1 && <Badge tone="gold">{a.open_reports} open reports</Badge>}
    </div>
  );
}

/** Inline form: restrict an author (mute, or no links) for a chosen time. */
function RestrictForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (v: RestrictInput) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<'muted' | 'no_links'>('muted');
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 3;
  return (
    <div className="mt-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-4">
      <p className="mb-3 font-outfit text-xs text-dash-text-quiet">
        The user is told their access was restricted. Reading and liking stay available.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="font-outfit text-xs text-dash-text-quiet">
          Restriction
          <select value={kind} onChange={(e) => setKind(e.target.value as 'muted' | 'no_links')} className={`${inputCls} mt-1`}>
            <option value="muted">Mute: cannot post or comment</option>
            <option value="no_links">No links in posts or comments</option>
          </select>
        </label>
        <label className="font-outfit text-xs text-dash-text-quiet">
          Duration
          <select value={days} onChange={(e) => setDays(e.target.value)} className={`${inputCls} mt-1`}>
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="365">1 year</option>
            <option value="0">Permanent (until lifted)</option>
          </select>
        </label>
      </div>
      <label className="mt-3 block font-outfit text-xs text-dash-text-quiet">
        Reason (kept in the record, minimum 3 characters)
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={500}
          className={`${inputCls} mt-1 resize-none`}
          placeholder="Why is this user being restricted?"
        />
      </label>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !valid}
          onClick={() => onSubmit({ kind, days: Number(days) || undefined, reason: reason.trim() })}
          className={btnDanger}
        >
          {busy ? 'Working…' : 'Restrict user'}
        </button>
      </div>
    </div>
  );
}

/** Inline form: ask for a note/reason, then confirm a destructive action. */
function ConfirmForm({
  label,
  hint,
  busy,
  required,
  onSubmit,
  onCancel,
}: {
  label: string;
  hint: string;
  busy: boolean;
  required: boolean;
  onSubmit: (note: string) => void;
  onCancel: () => void;
}) {
  const [note, setNote] = useState('');
  const valid = !required || note.trim().length >= 3;
  return (
    <div className="mt-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-4">
      <p className="mb-2 font-outfit text-xs text-dash-text-quiet">{hint}</p>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        maxLength={required ? 2000 : 500}
        className={`${inputCls} resize-none`}
        placeholder={required ? 'Reason (required)' : 'Note (optional)'}
      />
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancel
        </button>
        <button type="button" disabled={busy || !valid} onClick={() => onSubmit(note.trim())} className={btnDanger}>
          {busy ? 'Working…' : label}
        </button>
      </div>
    </div>
  );
}

function Loading({ text }: { text: string }) {
  return <p className="font-outfit text-sm text-dash-text-quiet">{text}</p>;
}
function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
      <p className="font-outfit text-sm text-dash-text-quiet">{text}</p>
    </div>
  );
}

type Panel = 'remove' | 'restrict' | 'suspend' | null;
type Api = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;
interface TabProps {
  api: Api;
  onError: (m: string | null) => void;
  onDone: (m: string) => void;
}

/** Shared by the Reports and Auto-flagged tabs: run an action, restrict or suspend the author of an item. */
function useAuthorActions({ api, onError, onDone }: TabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<string>): Promise<boolean> => {
    setBusyId(id);
    onError(null);
    try {
      onDone(await fn());
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed.');
      return false;
    } finally {
      setBusyId(null);
    }
  };
  const restrict = (itemId: string, authorId: string, v: RestrictInput) =>
    run(itemId, async () => {
      await api('/api/admin/feed/restrictions', {
        method: 'POST',
        body: { user_id: authorId, kind: v.kind, reason: v.reason, ...(v.days ? { days: v.days } : {}) },
      });
      return v.kind === 'muted' ? 'User muted.' : 'User can no longer post links.';
    });
  const suspend = (itemId: string, authorId: string, reason: string) =>
    run(itemId, async () => {
      await api(`/api/admin/users/${authorId}/suspend`, { method: 'POST', body: { reason } });
      return 'Account suspended. The user can no longer sign in to Lyftrr. Restore it from Accounts.';
    });
  return { busyId, run, restrict, suspend };
}

// ── page ───────────────────────────────────────────────────────────────────

export default function AdminFeedModerationPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<Tab>('reports');
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const api = useCallback<Api>(
    async <T,>(path: string, init?: { method?: string; body?: unknown }): Promise<T> => {
      const token = await getToken();
      const hasBody = init?.body !== undefined;
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}${path}`, {
        method: init?.method ?? 'GET',
        headers: { Authorization: `Bearer ${token}`, ...(hasBody ? { 'Content-Type': 'application/json' } : {}) },
        ...(hasBody ? { body: JSON.stringify(init?.body) } : {}),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        const code = j.error ?? '';
        throw new Error(ERROR_TEXT[code] ?? j.message ?? (code || `Request failed (${res.status})`));
      }
      return (await res.json()) as T;
    },
    [getToken],
  );

  const loadStats = useCallback(async () => {
    try {
      setStats(await api<Stats>('/api/admin/feed/stats'));
    } catch {
      /* the tab itself shows the error */
    }
  }, [api]);

  useEffect(() => {
    let alive = true;
    api<Stats>('/api/admin/feed/stats')
      .then((s) => {
        if (alive) setStats(s);
      })
      .catch(() => undefined); // the active tab shows any error
    return () => {
      alive = false;
    };
  }, [api]);

  const done = useCallback(
    (message: string) => {
      setNotice(message);
      setError(null);
      void loadStats();
    },
    [loadStats],
  );

  const TABS: Array<{ id: Tab; label: string; count: number | undefined }> = [
    { id: 'reports', label: 'Reports', count: stats?.open_reports },
    { id: 'flagged', label: 'Auto-flagged', count: stats?.system_hidden },
    { id: 'restrictions', label: 'Restricted users', count: stats?.active_restrictions },
    { id: 'links', label: 'Blocked links', count: stats?.blocked_domains },
    { id: 'webinars', label: 'Webinars', count: undefined },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Feed Moderation</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Review reported and auto-flagged posts, restrict spammers, and block spam links. Every action is recorded.
        </p>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setNotice(null);
              setError(null);
            }}
            className={`rounded-[10px] border px-3.5 py-2 font-outfit text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'border-brand-cyan/60 bg-dash-tag-blue-bg text-auth-text'
                : 'border-dash-input-border text-dash-text-quiet hover:border-brand-cyan/30'
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] ${
                  t.count > 0 && (t.id === 'reports' || t.id === 'flagged')
                    ? 'bg-dash-badge-red/20 text-dash-badge-red'
                    : 'bg-white/10 text-dash-text-quiet'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="mb-4 rounded-[20px] border-[0.5px] border-dash-success-green/30 bg-dash-success-green/10 px-5 py-4"
        >
          <p className="font-outfit text-sm text-dash-success-green">{notice}</p>
        </div>
      )}

      {tab === 'reports' && <ReportsTab api={api} onError={setError} onDone={done} />}
      {tab === 'flagged' && <FlaggedTab api={api} onError={setError} onDone={done} />}
      {tab === 'restrictions' && <RestrictionsTab api={api} onError={setError} onDone={done} />}
      {tab === 'links' && <LinksTab api={api} onError={setError} onDone={done} />}
      {tab === 'webinars' && <WebinarsTab api={api} onError={setError} onDone={done} />}
    </div>
  );
}

// ── Reports ────────────────────────────────────────────────────────────────

function ReportsTab(props: TabProps) {
  const { api, onError } = props;
  const [status, setStatus] = useState<ReportStatus | 'all'>('open');
  const [items, setItems] = useState<ReportItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState<{ id: string; kind: Panel } | null>(null);
  const actions = useAuthorActions(props);

  const load = useCallback(
    async (more: string | null) => {
      setLoading(true);
      onError(null);
      try {
        const q = new URLSearchParams({ status, limit: '20', ...(more ? { cursor: more } : {}) });
        const res = await api<{ items: ReportItem[]; next_cursor: string | null }>(`/api/admin/reports?${q.toString()}`);
        setItems((prev) => (more ? [...prev, ...res.items] : res.items));
        setCursor(res.next_cursor);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Failed to load reports.');
      } finally {
        setLoading(false);
      }
    },
    [api, status, onError],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const resolve = (item: ReportItem, action: 'remove' | 'dismiss', note: string) =>
    actions.run(item.id, async () => {
      await api(`/api/admin/reports/${item.id}`, { method: 'PATCH', body: { action, ...(note ? { note } : {}) } });
      setPanel(null);
      await load(null);
      return action === 'remove'
        ? 'Content removed. The author and reporters were notified.'
        : 'Reports dismissed and the content is visible again.';
    });

  const statusLabels: Record<ReportStatus | 'all', string> = {
    open: 'Open',
    resolved_removed: 'Removed',
    resolved_dismissed: 'Dismissed',
    all: 'All',
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(statusLabels) as Array<ReportStatus | 'all'>).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`${btnGhost} ${status === s ? '!border-brand-cyan/60 text-auth-text' : ''}`}
          >
            {statusLabels[s]}
          </button>
        ))}
      </div>

      {loading && items.length === 0 ? (
        <Loading text="Loading reports…" />
      ) : items.length === 0 ? (
        <Empty text={status === 'open' ? 'No open reports. The queue is clear.' : 'Nothing here.'} />
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((r) => {
            const open = r.status === 'open';
            const busy = actions.busyId === r.id;
            const p = panel?.id === r.id ? panel.kind : null;
            const author = r.target.author;
            return (
              <div key={r.id} className={card}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="red">{REASON_LABEL[r.reason] ?? r.reason}</Badge>
                  <Badge tone="grey">{r.target.kind}</Badge>
                  <Badge tone={r.total_reports >= 3 ? 'red' : 'gold'}>
                    {r.total_reports} report{r.total_reports === 1 ? '' : 's'}
                  </Badge>
                  {r.target.hidden && <Badge tone="gold">Hidden from feed</Badge>}
                  {!open && (
                    <Badge tone={r.status === 'resolved_removed' ? 'red' : 'green'}>
                      {r.status === 'resolved_removed' ? 'Removed' : 'Dismissed'}
                    </Badge>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words font-urbanist text-sm text-dash-text-body">
                  {r.target.snippet ?? '[content no longer available]'}
                </p>
                {author && <AuthorLine a={author} />}
                <p className="mt-1 font-outfit text-xs text-dash-text-faint">
                  Reported by {r.reporter.name} · {when(r.created_at)}
                  {r.details ? ` · “${r.details}”` : ''}
                </p>

                {open && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => setPanel({ id: r.id, kind: 'remove' })} className={btnDanger}>
                      Remove content
                    </button>
                    <button type="button" disabled={busy} onClick={() => void resolve(r, 'dismiss', '')} className={btnPrimary}>
                      Dismiss (keep content)
                    </button>
                    {author && author.account_status === 'active' && (
                      <>
                        <button type="button" disabled={busy} onClick={() => setPanel({ id: r.id, kind: 'restrict' })} className={btnGhost}>
                          Restrict author
                        </button>
                        <button type="button" disabled={busy} onClick={() => setPanel({ id: r.id, kind: 'suspend' })} className={btnGhost}>
                          Suspend account
                        </button>
                      </>
                    )}
                  </div>
                )}

                {p === 'remove' && (
                  <ConfirmForm
                    label="Remove content"
                    hint="The content is taken down for everyone and every open report on it is resolved."
                    required={false}
                    busy={busy}
                    onCancel={() => setPanel(null)}
                    onSubmit={(n) => void resolve(r, 'remove', n)}
                  />
                )}
                {p === 'restrict' && author && (
                  <RestrictForm
                    busy={busy}
                    onCancel={() => setPanel(null)}
                    onSubmit={(v) => void actions.restrict(r.id, author.id, v).then((ok) => { if (ok) { setPanel(null); void load(null); } })}
                  />
                )}
                {p === 'suspend' && author && (
                  <ConfirmForm
                    label="Suspend account"
                    hint={`Suspending blocks ${author.name} from signing in to all of Lyftrr, not just the Feed. Use it for fake or abusive accounts.`}
                    required
                    busy={busy}
                    onCancel={() => setPanel(null)}
                    onSubmit={(reason) => void actions.suspend(r.id, author.id, reason).then((ok) => { if (ok) { setPanel(null); void load(null); } })}
                  />
                )}
              </div>
            );
          })}
          {cursor && (
            <button type="button" disabled={loading} onClick={() => void load(cursor)} className={`${btnGhost} self-center`}>
              {loading ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Auto-flagged (hidden by the system, no user report) ────────────────────

function FlaggedTab(props: TabProps) {
  const { api, onError } = props;
  const [items, setItems] = useState<FlaggedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState<{ id: string; kind: Panel } | null>(null);
  const actions = useAuthorActions(props);

  const load = useCallback(async () => {
    setLoading(true);
    onError(null);
    try {
      setItems((await api<{ items: FlaggedItem[] }>('/api/admin/feed/hidden?limit=30')).items);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load flagged posts.');
    } finally {
      setLoading(false);
    }
  }, [api, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolve = (item: FlaggedItem, action: 'restore' | 'remove', note: string) =>
    actions.run(item.id, async () => {
      await api(`/api/admin/feed/hidden/${item.id}`, { method: 'PATCH', body: { action, ...(note ? { note } : {}) } });
      setPanel(null);
      await load();
      return action === 'remove' ? 'Post removed.' : 'Post restored to the feed.';
    });

  if (loading && items.length === 0) return <Loading text="Loading flagged posts…" />;
  if (items.length === 0) return <Empty text="Nothing flagged by the system right now." />;
  return (
    <div className="flex flex-col gap-2.5">
      <p className="font-outfit text-xs text-dash-text-faint">
        These posts were hidden automatically (for example link spam) before anyone reported them. They stay hidden until you decide.
      </p>
      {items.map((it) => {
        const busy = actions.busyId === it.id;
        const p = panel?.id === it.id ? panel.kind : null;
        return (
          <div key={it.id} className={card}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="gold">Auto-hidden</Badge>
              <Badge tone="grey">{it.kind}</Badge>
              <span className="font-outfit text-xs text-dash-text-faint">{when(it.hidden_at)}</span>
            </div>
            {it.title && <p className="mt-2 font-outfit text-[15px] font-semibold text-auth-text">{it.title}</p>}
            <p className="mt-1 whitespace-pre-wrap break-words font-urbanist text-sm text-dash-text-body">{it.snippet}</p>
            <AuthorLine a={it.author} />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void resolve(it, 'restore', '')} className={btnPrimary}>
                Looks fine, restore
              </button>
              <button type="button" disabled={busy} onClick={() => setPanel({ id: it.id, kind: 'remove' })} className={btnDanger}>
                Remove
              </button>
              {it.author.account_status === 'active' && (
                <>
                  <button type="button" disabled={busy} onClick={() => setPanel({ id: it.id, kind: 'restrict' })} className={btnGhost}>
                    Restrict author
                  </button>
                  <button type="button" disabled={busy} onClick={() => setPanel({ id: it.id, kind: 'suspend' })} className={btnGhost}>
                    Suspend account
                  </button>
                </>
              )}
            </div>
            {p === 'remove' && (
              <ConfirmForm
                label="Remove post"
                hint="The post is taken down and the author is notified."
                required={false}
                busy={busy}
                onCancel={() => setPanel(null)}
                onSubmit={(n) => void resolve(it, 'remove', n)}
              />
            )}
            {p === 'restrict' && (
              <RestrictForm
                busy={busy}
                onCancel={() => setPanel(null)}
                onSubmit={(v) => void actions.restrict(it.id, it.author.id, v).then((ok) => { if (ok) { setPanel(null); void load(); } })}
              />
            )}
            {p === 'suspend' && (
              <ConfirmForm
                label="Suspend account"
                hint={`Suspending blocks ${it.author.name} from signing in to all of Lyftrr.`}
                required
                busy={busy}
                onCancel={() => setPanel(null)}
                onSubmit={(reason) => void actions.suspend(it.id, it.author.id, reason).then((ok) => { if (ok) { setPanel(null); void load(); } })}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Restricted users ───────────────────────────────────────────────────────

function RestrictionsTab({ api, onError, onDone }: TabProps) {
  const [activeOnly, setActiveOnly] = useState(true);
  const [items, setItems] = useState<Restriction[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    onError(null);
    try {
      setItems((await api<{ items: Restriction[] }>(`/api/admin/feed/restrictions?active=${activeOnly}&limit=100`)).items);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load restrictions.');
    } finally {
      setLoading(false);
    }
  }, [api, activeOnly, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function lift(id: string) {
    setBusyId(id);
    onError(null);
    try {
      await api(`/api/admin/feed/restrictions/${id}`, { method: 'DELETE' });
      onDone('Restriction lifted. The user can use the Feed normally again.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to lift restriction.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <button type="button" onClick={() => setActiveOnly(true)} className={`${btnGhost} ${activeOnly ? '!border-brand-cyan/60 text-auth-text' : ''}`}>
          Active
        </button>
        <button type="button" onClick={() => setActiveOnly(false)} className={`${btnGhost} ${!activeOnly ? '!border-brand-cyan/60 text-auth-text' : ''}`}>
          History
        </button>
      </div>
      {loading && items.length === 0 ? (
        <Loading text="Loading restrictions…" />
      ) : items.length === 0 ? (
        <Empty
          text={
            activeOnly
              ? 'No users are restricted. Restrict an author from a report or flagged post.'
              : 'No restrictions recorded yet.'
          }
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((r) => {
            const lifted = r.lifted_at !== null;
            const expired = !lifted && r.expires_at !== null && new Date(r.expires_at).getTime() < Date.now();
            return (
              <div key={r.id} className={`${card} flex flex-wrap items-start justify-between gap-3`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-outfit text-[15px] font-semibold text-auth-text">{r.user.name}</p>
                    <Badge tone="red">{r.kind === 'muted' ? 'Muted' : 'No links'}</Badge>
                    {lifted && <Badge tone="grey">Lifted</Badge>}
                    {expired && <Badge tone="grey">Expired</Badge>}
                  </div>
                  <p className="mt-1 font-urbanist text-sm text-dash-text-body">{r.reason}</p>
                  <p className="mt-1 font-outfit text-xs text-dash-text-faint">
                    Since {when(r.created_at)} · {r.expires_at ? `until ${when(r.expires_at)}` : 'permanent until lifted'}
                  </p>
                </div>
                {!lifted && !expired && (
                  <button type="button" disabled={busyId === r.id} onClick={() => void lift(r.id)} className={btnGhost}>
                    {busyId === r.id ? 'Working…' : 'Lift restriction'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Blocked links ──────────────────────────────────────────────────────────

function LinksTab({ api, onError, onDone }: TabProps) {
  const [data, setData] = useState<BlockedDomains | null>(null);
  const [domain, setDomain] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    onError(null);
    try {
      setData(await api<BlockedDomains>('/api/admin/feed/blocked-domains'));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load blocked links.');
    }
  }, [api, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    setBusy(true);
    onError(null);
    try {
      await api('/api/admin/feed/blocked-domains', {
        method: 'POST',
        body: { domain, ...(reason.trim() ? { reason: reason.trim() } : {}) },
      });
      setDomain('');
      setReason('');
      onDone('Domain blocked. Posts and comments linking to it (or its subdomains) are rejected.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to block domain.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: string) {
    setBusy(true);
    onError(null);
    try {
      await api(`/api/admin/feed/blocked-domains/${encodeURIComponent(d)}`, { method: 'DELETE' });
      onDone('Domain unblocked.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to unblock domain.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className={card}>
        <p className="mb-3 font-outfit text-sm font-semibold text-auth-text">Block a domain</p>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="spam-site.com" aria-label="Domain to block" className={inputCls} />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" maxLength={200} aria-label="Reason" className={inputCls} />
          <button type="button" disabled={busy || domain.trim().length < 3} onClick={() => void add()} className={btnDanger}>
            Block
          </button>
        </div>
        <p className="mt-2 font-outfit text-xs text-dash-text-faint">
          Subdomains are blocked too. Other limits always apply: at most 3 links per post or comment, and no links from accounts
          under 3 days old (verified Lifters excepted).
        </p>
      </div>

      {!data ? (
        <Loading text="Loading…" />
      ) : (
        <>
          <div className={card}>
            <p className="mb-2 font-outfit text-sm font-semibold text-auth-text">Blocked by admins ({data.items.length})</p>
            {data.items.length === 0 ? (
              <p className="font-outfit text-xs text-dash-text-quiet">None yet.</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {data.items.map((d) => (
                  <li key={d.domain} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="font-outfit text-sm text-auth-text">{d.domain}</p>
                      {d.reason && <p className="font-outfit text-xs text-dash-text-quiet">{d.reason}</p>}
                    </div>
                    <button type="button" disabled={busy} onClick={() => void remove(d.domain)} className={btnGhost}>
                      Unblock
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={card}>
            <p className="mb-2 font-outfit text-sm font-semibold text-auth-text">
              Always blocked (link shorteners hide the real destination)
            </p>
            <div className="flex flex-wrap gap-2">
              {data.built_in.map((d) => (
                <Badge key={d} tone="grey">
                  {d}
                </Badge>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Webinars ───────────────────────────────────────────────────────────────

function WebinarsTab({ api, onError, onDone }: TabProps) {
  const [status, setStatus] = useState<'published' | 'cancelled' | 'draft' | 'all'>('published');
  const [items, setItems] = useState<AdminWebinar[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [panel, setPanel] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    onError(null);
    try {
      setItems((await api<{ items: AdminWebinar[] }>(`/api/admin/webinars?status=${status}&limit=50`)).items);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load webinars.');
    } finally {
      setLoading(false);
    }
  }, [api, status, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, action: 'hide' | 'unhide' | 'cancel', reason?: string) {
    setBusyId(id);
    onError(null);
    try {
      await api(`/api/admin/webinars/${id}`, { method: 'PATCH', body: { action, ...(reason ? { reason } : {}) } });
      setPanel(null);
      onDone(action === 'cancel' ? 'Webinar cancelled. Registered members were notified.' : action === 'hide' ? 'Webinar hidden from the public pages.' : 'Webinar is visible again.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(['published', 'cancelled', 'draft', 'all'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setStatus(s)} className={`${btnGhost} ${status === s ? '!border-brand-cyan/60 text-auth-text' : ''}`}>
            {{ published: 'Published', cancelled: 'Cancelled', draft: 'Drafts', all: 'All' }[s]}
          </button>
        ))}
      </div>
      {loading && items.length === 0 ? (
        <Loading text="Loading webinars…" />
      ) : items.length === 0 ? (
        <Empty text="No webinars here." />
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((w) => (
            <div key={w.id} className={card}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-outfit text-[15px] font-semibold text-auth-text">{w.title}</p>
                    <Badge tone={w.phase === 'cancelled' ? 'red' : w.phase === 'live' ? 'gold' : 'grey'}>{w.phase}</Badge>
                    {w.hidden && <Badge tone="red">Hidden</Badge>}
                  </div>
                  <p className="mt-1 font-outfit text-xs text-dash-text-quiet">
                    Hosted by {w.host.name} · {when(w.starts_at)} · {w.registered_count} registered
                  </p>
                </div>
                {w.status !== 'cancelled' && (
                  <div className="flex flex-wrap gap-2">
                    {w.slug && <a href={`/webinars/${w.slug}`} target="_blank" rel="noopener noreferrer" className={btnGhost}>Open</a>}
                    <button type="button" disabled={busyId === w.id} onClick={() => void act(w.id, w.hidden ? 'unhide' : 'hide')} className={btnGhost}>{w.hidden ? 'Unhide' : 'Hide'}</button>
                    {w.phase !== 'ended' && <button type="button" disabled={busyId === w.id} onClick={() => setPanel(panel === w.id ? null : w.id)} className={btnDanger}>Cancel webinar</button>}
                  </div>
                )}
              </div>
              {panel === w.id && (
                <ConfirmForm label="Cancel webinar" hint="Registered members are told it was cancelled, with your reason. This cannot be undone." required busy={busyId === w.id} onCancel={() => setPanel(null)} onSubmit={(r) => void act(w.id, 'cancel', r)} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
