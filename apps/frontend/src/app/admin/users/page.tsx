'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type UserType = 'riser' | 'lifter' | 'both';
type AccountStatus = 'active' | 'suspended' | 'deleted';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  user_type: string;
  plan: string;
  is_admin: boolean;
  account_status: AccountStatus;
  suspended_at: string | null;
  suspended_reason: string | null;
  suspended_by: string | null;
  // App Store / Google Play sandbox (test) purchases grant real access on this
  // account — App Review demo account, internal QA. Off for everyone else.
  sandbox_purchases_allowed: boolean;
  created_at: string;
}

const TYPE_FILTERS: { label: string; value: UserType | '' }[] = [
  { label: 'All roles', value: '' },
  { label: 'Riser', value: 'riser' },
  { label: 'Lifter', value: 'lifter' },
  { label: 'Both', value: 'both' },
];

const STATUS_FILTERS: { label: string; value: AccountStatus | '' }[] = [
  { label: 'All statuses', value: '' },
  { label: 'Active', value: 'active' },
  { label: 'Suspended', value: 'suspended' },
  { label: 'Deleted', value: 'deleted' },
];

const STATUS_STYLE: Record<AccountStatus, string> = {
  active: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  suspended: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
  // Self-deleted (account-deletion.service.ts) — distinct from admin-initiated
  // 'suspended': neutral, not alarm-red, since this wasn't a moderation action.
  deleted: 'bg-dash-text-quiet/15 text-dash-text-quiet border-dash-text-quiet/30',
};

function initialsFromName(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase() || '?'
  );
}

const PAGE_SIZE = 20;

export default function AdminUsersPage() {
  const { getToken } = useAuth();

  const [rows, setRows] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [userType, setUserType] = useState<UserType | ''>('');
  const [accountStatus, setAccountStatus] = useState<AccountStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [suspendPanelId, setSuspendPanelId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [search, userType, accountStatus]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (search) params.set('search', search);
      if (userType) params.set('user_type', userType);
      if (accountStatus) params.set('account_status', accountStatus);
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/users?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { users: AdminUser[]; total: number; totalPages: number };
      setRows(data.users);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load accounts.');
    } finally {
      setLoading(false);
    }
  }, [getToken, page, search, userType, accountStatus]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  async function suspend(id: string) {
    const reason = suspendReason.trim();
    if (!reason) return;
    setActingId(id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/users/${id}/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Request failed (${res.status})`);
      }
      const updated = (await res.json()) as AdminUser;
      setRows((prev) => prev.map((u) => (u.id === id ? updated : u)));
      setSuspendPanelId(null);
      setSuspendReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suspend failed.');
    } finally {
      setActingId(null);
    }
  }

  async function setSandboxPurchases(id: string, allowed: boolean) {
    setActingId(id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/users/${id}/sandbox-purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ allowed }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Request failed (${res.status})`);
      }
      const updated = (await res.json()) as AdminUser;
      setRows((prev) => prev.map((u) => (u.id === id ? updated : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update test purchases.');
    } finally {
      setActingId(null);
    }
  }

  async function restore(id: string) {
    setActingId(id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/users/${id}/restore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Request failed (${res.status})`);
      }
      const updated = (await res.json()) as AdminUser;
      setRows((prev) => prev.map((u) => (u.id === id ? updated : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setActingId(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Accounts</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Search any Riser or Lifter account, suspend or restore access, and allow app-store test purchases for
          review or QA accounts. Every action is audit-logged.
        </p>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-[340px]">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dash-text-quiet"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
          </svg>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, email, or phone…"
            className="w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg py-2.5 pl-10 pr-3.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
          />
        </div>

        <select
          value={userType}
          onChange={(e) => setUserType(e.target.value as UserType | '')}
          className="rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan"
        >
          {TYPE_FILTERS.map((f) => (
            <option key={f.label} value={f.value}>{f.label}</option>
          ))}
        </select>

        <select
          value={accountStatus}
          onChange={(e) => setAccountStatus(e.target.value as AccountStatus | '')}
          className="rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan"
        >
          {STATUS_FILTERS.map((f) => (
            <option key={f.label} value={f.value}>{f.label}</option>
          ))}
        </select>

        {!loading && total > 0 && (
          <p className="font-outfit text-xs text-dash-text-quiet">
            {total} {total === 1 ? 'account' : 'accounts'}
          </p>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading accounts…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">
            No accounts{search ? ` matching "${search}"` : ''}.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {rows.map((u) => {
            const busy = actingId === u.id;
            const panelOpen = suspendPanelId === u.id;

            return (
              <div
                key={u.id}
                className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5 sm:px-5"
              >
                <div className="flex flex-wrap items-center gap-3.5">
                  {u.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={u.avatar_url} alt={u.name} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-xs font-bold text-text-primary">
                      {initialsFromName(u.name)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{u.name}</p>
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${STATUS_STYLE[u.account_status]}`}>
                        {u.account_status}
                      </span>
                      <span className="shrink-0 font-outfit text-[11px] uppercase tracking-wide text-dash-text-faint">
                        {u.user_type}
                      </span>
                      {u.sandbox_purchases_allowed && (
                        <span className="shrink-0 rounded border border-brand-cyan/30 bg-brand-cyan/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-brand-cyan">
                          Test purchases on
                        </span>
                      )}
                    </div>
                    <p className="truncate font-outfit text-xs text-dash-text-quiet">
                      {u.email}{u.phone ? ` · ${u.phone}` : ''}
                    </p>
                    {u.account_status === 'suspended' && u.suspended_reason && (
                      <p className="mt-1 font-urbanist text-xs text-dash-badge-red">Reason: {u.suspended_reason}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {!u.is_admin && u.account_status !== 'deleted' && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={u.sandbox_purchases_allowed}
                        onClick={() => void setSandboxPurchases(u.id, !u.sandbox_purchases_allowed)}
                        disabled={busy}
                        title="Lets App Store / Google Play sandbox (test) purchases unlock the paid plan on this account only. For the App Review demo account and internal QA."
                        className="rounded-[10px] border border-dash-input-border px-3.5 py-2 font-outfit text-xs font-semibold text-auth-text transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {u.sandbox_purchases_allowed ? 'Stop test purchases' : 'Allow test purchases'}
                      </button>
                    )}
                    {u.is_admin ? (
                      <span className="font-outfit text-xs text-dash-text-quiet">Staff account</span>
                    ) : u.account_status === 'deleted' ? (
                      // Self-serve deletion — no admin restore action exists for this
                      // (distinct from admin-initiated 'suspended', which does).
                      <span className="font-outfit text-xs text-dash-text-quiet">Account deleted by user</span>
                    ) : u.account_status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSuspendPanelId(panelOpen ? null : u.id);
                          setSuspendReason('');
                        }}
                        disabled={busy}
                        aria-expanded={panelOpen}
                        className="rounded-[10px] border border-dash-badge-red/50 px-3.5 py-2 font-outfit text-xs font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void restore(u.id)}
                        disabled={busy}
                        className="rounded-[10px] bg-dash-success-green px-3.5 py-2 font-outfit text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {busy ? 'Working…' : 'Restore'}
                      </button>
                    )}
                  </div>
                </div>

                {panelOpen && (
                  <div className="mt-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-4">
                    <label htmlFor={`suspend-reason-${u.id}`} className="mb-1.5 block font-outfit text-xs text-dash-text-quiet">
                      Why is this account being suspended? <span className="text-dash-badge-red">(required)</span>
                    </label>
                    <textarea
                      id={`suspend-reason-${u.id}`}
                      autoFocus
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                      placeholder="What happened? This is visible to other admins."
                      rows={3}
                      className="w-full resize-none rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                    />
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => { setSuspendPanelId(null); setSuspendReason(''); }}
                        className="rounded-[10px] px-4 py-2 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void suspend(u.id)}
                        disabled={busy || !suspendReason.trim()}
                        className="rounded-[10px] bg-dash-badge-red px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busy ? 'Working…' : 'Confirm Suspend'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <p className="font-outfit text-xs text-dash-text-quiet">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded-[10px] border border-dash-input-border px-4 py-2 font-outfit text-sm text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded-[10px] border border-dash-input-border px-4 py-2 font-outfit text-sm text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
