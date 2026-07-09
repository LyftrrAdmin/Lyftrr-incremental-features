'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

interface PendingSkill {
  key: string;
  label: string;
  category: string;
  created_at: string;
}

interface RowDraft {
  label: string;
  category: string;
}

export default function AdminSkillsPage() {
  const { getToken } = useAuth();
  const [pending, setPending] = useState<PendingSkill[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchPending = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/skills/pending`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { pending: PendingSkill[]; categories: string[] };
      setPending(data.pending);
      setCategories(data.categories);
      setDrafts(Object.fromEntries(data.pending.map(s => [s.key, { label: s.label, category: s.category }])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pending skills.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void fetchPending();
  }, [fetchPending]);

  function updateDraft(key: string, patch: Partial<RowDraft>) {
    setDrafts(prev => ({ ...prev, [key]: { ...prev[key], label: prev[key]?.label ?? '', category: prev[key]?.category ?? 'other', ...patch } }));
  }

  async function promote(skill: PendingSkill) {
    const draft = drafts[skill.key] ?? { label: skill.label, category: skill.category };
    setBusyKey(skill.key);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/skills/${skill.key}/promote`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: draft.label, category: draft.category }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Promote failed (${res.status})`);
      }
      setNotice(`Promoted "${draft.label}" — it's now in search and recommendations.`);
      await fetchPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promote failed.');
    } finally {
      setBusyKey(null);
    }
  }

  async function reject(skill: PendingSkill) {
    if (!window.confirm(`Reject "${skill.label}"? It will be removed from any profiles that added it, then deleted.`)) return;
    setBusyKey(skill.key);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/skills/${skill.key}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Reject failed (${res.status})`);
      }
      const j = (await res.json()) as { profiles_updated: number };
      setNotice(`Rejected "${skill.label}" (removed from ${j.profiles_updated} profile${j.profiles_updated === 1 ? '' : 's'}).`);
      await fetchPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reject failed.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Skill Review</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          User-submitted skills awaiting verification. Promoted skills appear in search and
          recommendations; rejected skills are removed from user profiles.
        </p>
      </div>

      {notice && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-success-green/30 bg-dash-success-green/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-success-green">{notice}</p>
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      ) : pending.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">No skills awaiting review.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
          <table className="w-full font-outfit text-sm">
            <thead>
              <tr className="border-b border-dash-card-divider text-left text-xs font-medium uppercase tracking-wider text-dash-text-quiet">
                <th className="px-6 py-4">Label</th>
                <th className="px-6 py-4">Key</th>
                <th className="px-6 py-4">Category</th>
                <th className="px-6 py-4">Submitted</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pending.map(skill => {
                const draft = drafts[skill.key] ?? { label: skill.label, category: skill.category };
                const busy = busyKey === skill.key;
                return (
                  <tr key={skill.key} className="border-b border-dash-card-divider transition-colors last:border-b-0 hover:bg-white/[0.02]">
                    <td className="px-6 py-3">
                      <input
                        type="text"
                        value={draft.label}
                        onChange={e => updateDraft(skill.key, { label: e.target.value })}
                        className="w-44 rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2.5 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan"
                      />
                    </td>
                    <td className="px-6 py-3 font-mono text-xs text-dash-text-quiet">{skill.key}</td>
                    <td className="px-6 py-3">
                      <select
                        value={draft.category}
                        onChange={e => updateDraft(skill.key, { category: e.target.value })}
                        className="rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan"
                      >
                        {!categories.includes(draft.category) && (
                          <option value={draft.category}>{draft.category}</option>
                        )}
                        {categories.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-6 py-3 text-dash-text-body">
                      {new Date(skill.created_at).toLocaleDateString()}
                    </td>
                    <td className="whitespace-nowrap px-6 py-3 text-right">
                      <button
                        onClick={() => promote(skill)}
                        disabled={busy || !draft.label.trim()}
                        className="rounded-[10px] bg-dash-success-green px-3.5 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? '…' : 'Promote'}
                      </button>
                      <button
                        onClick={() => reject(skill)}
                        disabled={busy}
                        className="ml-2 rounded-[10px] border border-dash-badge-red/40 bg-transparent px-3.5 py-1.5 text-xs font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
