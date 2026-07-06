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
        <h1 className="text-xl font-bold text-text-primary">Skill Review</h1>
        <p className="text-sm text-text-secondary mt-1">
          User-submitted skills awaiting verification. Promoted skills appear in search and
          recommendations; rejected skills are removed from user profiles.
        </p>
      </div>

      {notice && (
        <div className="mb-4 rounded-lg border border-accent-green/30 bg-accent-green/10 px-4 py-3">
          <p className="text-sm text-accent-green">{notice}</p>
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-accent-red/30 bg-accent-red/10 px-4 py-3">
          <p className="text-sm text-accent-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-text-secondary">Loading…</p>
      ) : pending.length === 0 ? (
        <div className="rounded-xl border border-elevated bg-card px-6 py-10 text-center">
          <p className="text-sm text-text-secondary">No skills awaiting review. 🎉</p>
        </div>
      ) : (
        <div className="rounded-xl border border-elevated bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-elevated text-left text-xs uppercase tracking-wider text-text-muted">
                <th className="px-4 py-3 font-medium">Label</th>
                <th className="px-4 py-3 font-medium">Key</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Submitted</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pending.map(skill => {
                const draft = drafts[skill.key] ?? { label: skill.label, category: skill.category };
                const busy = busyKey === skill.key;
                return (
                  <tr key={skill.key} className="border-b border-elevated/60 last:border-b-0">
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        value={draft.label}
                        onChange={e => updateDraft(skill.key, { label: e.target.value })}
                        className="w-44 rounded-md border border-elevated bg-base px-2.5 py-1.5 text-sm text-text-primary outline-none focus:border-accent-cyan"
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-text-secondary">{skill.key}</td>
                    <td className="px-4 py-3">
                      <select
                        value={draft.category}
                        onChange={e => updateDraft(skill.key, { category: e.target.value })}
                        className="rounded-md border border-elevated bg-base px-2 py-1.5 text-sm text-text-primary outline-none focus:border-accent-cyan"
                      >
                        {!categories.includes(draft.category) && (
                          <option value={draft.category}>{draft.category}</option>
                        )}
                        {categories.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                      {new Date(skill.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => promote(skill)}
                        disabled={busy || !draft.label.trim()}
                        className="rounded-md bg-accent-cyan px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer disabled:cursor-not-allowed"
                      >
                        {busy ? '…' : 'Promote'}
                      </button>
                      <button
                        onClick={() => reject(skill)}
                        disabled={busy}
                        className="ml-2 rounded-md border border-accent-red/40 bg-transparent px-3 py-1.5 text-xs font-semibold text-accent-red hover:bg-accent-red/10 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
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
