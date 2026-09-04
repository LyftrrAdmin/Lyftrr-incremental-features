'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

const STILL_EXPLORING_LABEL = "I'm still exploring";

/**
 * "Change Career Goal" on /edit-roadmap used to be a dead `<Link
 * href="/rise">` — this page is what it actually opens now. Submits the new
 * target role to POST /api/trajectory/change-goal (archives the current
 * trajectory, enqueues a fresh generate_paths job), then hands off to the
 * exact same /trajectory/generating -> /your-trajectory-matches ->
 * baseline-assessment flow a first-time onboarding already goes through —
 * that page already handles "a job is already in flight" gracefully
 * (see its own generation_in_progress handling), so no changes were needed
 * there.
 */
export default function ChangeCareerGoalPage() {
  const router = useRouter();
  const [targetRole, setTargetRole] = useState('');
  const [isExploring, setIsExploring] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    const role = isExploring ? STILL_EXPLORING_LABEL : targetRole.trim();
    if (!role) {
      setError('Enter a target role, or choose "I\'m still exploring".');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/change-goal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRole: role }),
      });
      if (res.status === 409) {
        setError('A trajectory generation is already in progress. Try again in a moment.');
        return;
      }
      if (!res.ok) {
        setError('Could not start generating your new roadmap. Please try again.');
        return;
      }
      router.push('/trajectory/generating');
    } catch {
      setError('Could not reach the server. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-dash-header-bg px-4">
      <div className="w-full max-w-[550px] rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8">
        <h1 className="font-outfit text-[26px] font-semibold text-dash-text-heading">Change Career Goal</h1>
        <p className="mt-2 font-outfit text-sm text-dash-insight-body">
          We&apos;ll build a new roadmap from this goal and your experience. If you already have a
          roadmap, it is kept but no longer active. If you have not started one yet, this starts it.
        </p>

        <div className="mt-8 flex flex-col gap-1.5">
          <label htmlFor="new-target-role" className="font-outfit text-sm font-medium text-dash-label-text">
            New target role
          </label>
          <input
            id="new-target-role"
            type="text"
            value={targetRole}
            disabled={isExploring}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="e.g. Senior Product Manager"
            className="h-[52px] rounded-[10px] border border-dash-input-border bg-dash-input-bg px-4 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
          />
          <label className="mt-1 flex items-center gap-2 font-outfit text-xs text-dash-text-quiet">
            <input
              type="checkbox"
              checked={isExploring}
              onChange={(e) => {
                setIsExploring(e.target.checked);
                if (e.target.checked) setTargetRole('');
              }}
              className="h-4 w-4 accent-brand-cyan"
            />
            {STILL_EXPLORING_LABEL}
          </label>
        </div>

        {error && <p className="mt-4 font-outfit text-sm text-dash-badge-red">{error}</p>}

        <div className="mt-8 flex gap-3">
          <Link
            href="/edit-roadmap"
            className="flex h-[50px] flex-1 items-center justify-center rounded-[10px] border border-dash-card-border font-outfit text-[16px] font-medium text-dash-text-body-muted transition-colors hover:bg-white/5"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="flex h-[50px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting ? 'Starting…' : 'Build My New Roadmap'}
          </button>
        </div>
      </div>
    </div>
  );
}
