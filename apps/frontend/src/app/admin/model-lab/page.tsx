'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';

/**
 * Internal-only tool: generate trajectory paths with an explicit model
 * choice, to compare outputs across models. This calls a dedicated
 * synchronous admin endpoint (not the real user-facing async job queue) —
 * the model picked here is only ever used for the one request triggered on
 * this page.
 */

const MODEL_OPTIONS = [
  { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
] as const;

const SAMPLE_PROFILE = {
  current_role: 'Data Analyst',
  target_role: 'Product Manager',
  years_experience: 4,
  skills: ['SQL', 'Power BI', 'Stakeholder communication'],
  industry: 'Financial Services',
  professional_function: 'Data & Analytics',
};

export default function AdminModelLabPage() {
  const { getToken } = useAuth();
  const [model, setModel] = useState<(typeof MODEL_OPTIONS)[number]['value']>('gemini-3.8-flash');
  const [profileText, setProfileText] = useState(JSON.stringify(SAMPLE_PROFILE, null, 2));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  async function handleGenerate() {
    setError(null);
    setResult(null);
    let profile: unknown;
    try {
      profile = JSON.parse(profileText);
    } catch {
      setError('Profile is not valid JSON.');
      return;
    }
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/model-lab/generate-paths`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ profile, model }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (json && typeof json === 'object' && 'error' in json && String((json as { error?: unknown }).error)) ||
            `Request failed (${res.status})`,
        );
        return;
      }
      setResult(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Model Lab</h1>
        <p className="mt-1 text-sm text-white/60">
          Generate trajectory paths with a specific model to compare outputs. Internal use only — this does not
          affect the real trajectory-generation flow.
        </p>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-white/80" htmlFor="model-select">
          Model
        </label>
        <select
          id="model-select"
          className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
          value={model}
          onChange={e => setModel(e.target.value as (typeof MODEL_OPTIONS)[number]['value'])}
        >
          {MODEL_OPTIONS.map(opt => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-white/80" htmlFor="profile-json">
          Profile (JSON)
        </label>
        <textarea
          id="profile-json"
          className="h-56 w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 font-mono text-xs text-white"
          value={profileText}
          onChange={e => setProfileText(e.target.value)}
          spellCheck={false}
        />
      </div>

      <button
        type="button"
        onClick={() => void handleGenerate()}
        disabled={loading}
        className="rounded-md bg-teal-500 px-4 py-2 text-sm font-medium text-black disabled:opacity-50"
      >
        {loading ? 'Generating…' : 'Generate paths'}
      </button>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {result !== null && result !== undefined && (
        <pre className="overflow-x-auto rounded-md border border-white/10 bg-black/40 p-4 text-xs text-white/90">
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  );
}
