'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

interface AdminSummary {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  user_type: string;
  is_admin: boolean;
  is_owner: boolean;
  created_at: string;
}

interface CandidateUser {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  user_type: string;
  is_admin: boolean;
}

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

function Avatar({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  if (avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatarUrl} alt={name} className="h-10 w-10 shrink-0 rounded-full object-cover" />;
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-xs font-bold text-text-primary">
      {initialsFromName(name)}
    </div>
  );
}

export default function AdminAdminsPage() {
  const { getToken } = useAuth();

  const [admins, setAdmins] = useState<AdminSummary[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(true);
  const [adminsError, setAdminsError] = useState<string | null>(null);
  const [adminSearchInput, setAdminSearchInput] = useState('');
  const [adminSearch, setAdminSearch] = useState('');
  const [actingId, setActingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [candidateSearchInput, setCandidateSearchInput] = useState('');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidates, setCandidates] = useState<CandidateUser[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setAdminSearch(adminSearchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [adminSearchInput]);

  useEffect(() => {
    const t = setTimeout(() => setCandidateSearch(candidateSearchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [candidateSearchInput]);

  const fetchAdmins = useCallback(async () => {
    setAdminsLoading(true);
    setAdminsError(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ page: '1', limit: '100' });
      if (adminSearch) params.set('search', adminSearch);
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/admins?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { admins: AdminSummary[] };
      setAdmins(data.admins);
    } catch (err) {
      setAdminsError(err instanceof Error ? err.message : 'Failed to load admins.');
    } finally {
      setAdminsLoading(false);
    }
  }, [getToken, adminSearch]);

  useEffect(() => {
    void fetchAdmins();
  }, [fetchAdmins]);

  useEffect(() => {
    if (!candidateSearch) {
      setCandidates([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setCandidatesLoading(true);
      try {
        const token = await getToken();
        const params = new URLSearchParams({ page: '1', limit: '10', search: candidateSearch });
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/users?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { users: CandidateUser[] };
        if (!cancelled) setCandidates(data.users);
      } finally {
        if (!cancelled) setCandidatesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [candidateSearch, getToken]);

  async function promote(id: string) {
    setActingId(id);
    setActionError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/admins/${id}/promote`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          j.error === 'owner_required'
            ? 'Only the owner can grant or revoke admin access.'
            : (j.error ?? `Request failed (${res.status})`),
        );
      }
      setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, is_admin: true } : c)));
      await fetchAdmins();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Promote failed.');
    } finally {
      setActingId(null);
    }
  }

  async function demote(id: string) {
    setActingId(id);
    setActionError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/admins/${id}/demote`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          j.error === 'owner_required'
            ? 'Only the owner can grant or revoke admin access.'
            : j.error === 'cannot_demote_owner'
              ? 'The owner account cannot be demoted.'
              : (j.error ?? `Request failed (${res.status})`),
        );
      }
      await fetchAdmins();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Demote failed.');
    } finally {
      setActingId(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Admins</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Manage who has admin access. Only the owner can grant or revoke it.
        </p>
      </div>

      {actionError && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{actionError}</p>
        </div>
      )}

      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="font-outfit text-lg font-semibold text-auth-text">Current Admins</h2>
          <input
            type="text"
            value={adminSearchInput}
            onChange={(e) => setAdminSearchInput(e.target.value)}
            placeholder="Search admins by name or email…"
            className="w-full max-w-[320px] rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
          />
        </div>

        {adminsError && (
          <p className="mb-3 font-outfit text-sm text-dash-badge-red">{adminsError}</p>
        )}

        {adminsLoading ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading admins…</p>
        ) : admins.length === 0 ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-10 text-center">
            <p className="font-outfit text-sm text-dash-text-quiet">No admins found.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {admins.map((a) => {
              const busy = actingId === a.id;
              return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center gap-3.5 rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5 sm:px-5"
                >
                  <Avatar name={a.name} avatarUrl={a.avatar_url} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{a.name}</p>
                      {a.is_owner && (
                        <span className="shrink-0 rounded bg-dash-badge-purple/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-dash-badge-purple">
                          Owner
                        </span>
                      )}
                    </div>
                    <p className="truncate font-outfit text-xs text-dash-text-quiet">{a.email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {a.is_owner ? (
                      <span
                        className="font-outfit text-xs text-dash-text-quiet"
                        title="The owner account is protected and can't be demoted or deleted."
                      >
                        Protected
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void demote(a.id)}
                        disabled={busy}
                        className="rounded-[10px] border border-dash-badge-red/50 px-3.5 py-2 font-outfit text-xs font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busy ? 'Working…' : 'Remove Admin'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-outfit text-lg font-semibold text-auth-text">Grant Admin Access</h2>
        <input
          type="text"
          value={candidateSearchInput}
          onChange={(e) => setCandidateSearchInput(e.target.value)}
          placeholder="Search any account by name or email…"
          className="mb-3 w-full max-w-[340px] rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
        />

        {candidatesLoading && <p className="font-outfit text-sm text-dash-text-quiet">Searching…</p>}

        {!candidatesLoading && candidateSearch && candidates.length === 0 && (
          <p className="font-outfit text-sm text-dash-text-quiet">No accounts matching &quot;{candidateSearch}&quot;.</p>
        )}

        {candidates.length > 0 && (
          <div className="flex flex-col gap-2.5">
            {candidates.map((c) => {
              const busy = actingId === c.id;
              return (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center gap-3.5 rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5 sm:px-5"
                >
                  <Avatar name={c.name} avatarUrl={c.avatar_url} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{c.name}</p>
                    <p className="truncate font-outfit text-xs text-dash-text-quiet">
                      {c.email} · {c.user_type}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {c.is_admin ? (
                      <span className="font-outfit text-xs text-dash-text-quiet">Already admin</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void promote(c.id)}
                        disabled={busy}
                        className="brand-gradient-bg rounded-[10px] px-3.5 py-2 font-outfit text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {busy ? 'Working…' : 'Make Admin'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
