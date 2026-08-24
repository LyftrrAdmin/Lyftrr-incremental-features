'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { RISE_HOME_URL } from '@/lib/auth-redirect';

interface StageItem {
  id: string;
  number: number;
  name: string;
  skills: { name: string; status: string }[];
}

interface Trajectory {
  id: string;
  pathName: string;
  matchScorePct: number;
  stages: StageItem[];
}

interface RefinementStatus {
  canRefine: boolean;
  refinementsRemaining: number;
  refinementsTotal: number;
  cooldownDays: number;
  nextRefineAt: string | null;
  isFirstRefinement: boolean;
}

interface TrajectoryResponse {
  trajectory: Trajectory;
  userPlan: string;
}

type SkillPriority = { skill: string; priority: 'priority' | 'normal' };
type ToastState = { msg: string; type: 'success' | 'error' } | null;

const PLAN_LABEL: Record<string, string> = {
  discover: 'Discover',
  rise: 'Rise',
  accelerate: 'Accelerate',
};

export default function DashboardTrajectoryRefinePage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [trajectory, setTrajectory] = useState<Trajectory | null>(null);
  const [userPlan, setUserPlan] = useState<string>('discover');
  const [refinementStatus, setRefinementStatus] = useState<RefinementStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  const [freeText, setFreeText] = useState('');
  const [timelineMonths, setTimelineMonths] = useState(60);
  const [stages, setStages] = useState<StageItem[]>([]);
  const [skillPriorities, setSkillPriorities] = useState<SkillPriority[]>([]);
  const [diff, setDiff] = useState<{ added: string[]; removed: string[] } | null>(null);
  const [newStageName, setNewStageName] = useState('');
  const originalStageNames = useRef<string[]>([]);
  const dragIndex = useRef<number | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();

    void (async () => {
      try {
        const token = await getToken();
        const [trajRes, refRes] = await Promise.all([
          fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: ac.signal,
          }),
          fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refinement-status`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: ac.signal,
          }),
        ]);
        if (ac.signal.aborted) return;

        if (trajRes.ok) {
          const data = (await trajRes.json()) as TrajectoryResponse;
          setTrajectory(data.trajectory);
          setUserPlan(data.userPlan ?? 'discover');
          const initialStages = data.trajectory.stages ?? [];
          setStages(initialStages);
          originalStageNames.current = initialStages.map(s => s.name);
          const allSkills: SkillPriority[] = [];
          for (const s of initialStages) {
            for (const sk of s.skills ?? []) {
              if (!allSkills.find(p => p.skill === sk.name)) {
                allSkills.push({ skill: sk.name, priority: 'normal' });
              }
            }
          }
          setSkillPriorities(allSkills);
        } else {
          const j = (await trajRes.json().catch(() => ({}))) as { error?: string };
          setError(j.error ?? 'Could not load trajectory.');
        }

        if (refRes.ok) {
          setRefinementStatus((await refRes.json()) as RefinementStatus);
        }
      } catch {
        if (!ac.signal.aborted) setError('Could not reach the server.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();

    return () => ac.abort();
  }, [isLoaded, isSignedIn, getToken]);

  function showToast(msg: string, type: 'success' | 'error') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }

  function onDragStart(index: number) {
    dragIndex.current = index;
  }

  function onDragOver(e: React.DragEvent, index: number) {
    e.preventDefault();
    const from = dragIndex.current;
    if (from === null || from === index) return;
    setStages(prev => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(index, 0, item!);
      return next;
    });
    dragIndex.current = index;
  }

  function onDragEnd() {
    dragIndex.current = null;
  }

  function moveStageUp(index: number) {
    if (index === 0) return;
    setStages(prev => {
      const next = [...prev];
      const tmp = next[index - 1];
      next[index - 1] = next[index]!;
      next[index] = tmp!;
      return next;
    });
  }

  function moveStageDown(index: number) {
    setStages(prev => {
      if (index >= prev.length - 1) return prev;
      const next = [...prev];
      const tmp = next[index + 1];
      next[index + 1] = next[index]!;
      next[index] = tmp!;
      return next;
    });
  }

  function deleteStage(index: number) {
    setStages(prev => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)));
  }

  function addCustomStage() {
    const name = newStageName.trim();
    if (!name) return;
    setStages(prev => [
      ...prev,
      { id: `custom-${Date.now()}`, number: prev.length + 1, name, skills: [] },
    ]);
    setNewStageName('');
  }

  function toggleSkillPriority(skill: string) {
    setSkillPriorities(prev =>
      prev.map(p =>
        p.skill === skill
          ? { ...p, priority: p.priority === 'priority' ? 'normal' : 'priority' }
          : p,
      ),
    );
  }

  async function pollUntilComplete(token: string): Promise<boolean> {
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { status: string };
          if (data.status === 'complete') return true;
          if (data.status === 'failed') return false;
        }
      } catch {
        // network hiccup — keep polling
      }
    }
    return false;
  }

  async function submitRefine() {
    if (!refinementStatus?.canRefine) return;
    if (stages.length < 2) {
      showToast('At least 2 stages are required.', 'error');
      return;
    }
    setSubmitting(true);

    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          freeTextRequest: freeText.trim() || undefined,
          timelineMonths,
          stages: stages.map(s => ({ id: s.id, name: s.name })),
          skillPriorities,
          resetToOriginal: false,
        }),
      });

      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(j.error ?? 'Refinement failed.', 'error');
        setSubmitting(false);
        return;
      }

      const ok = await pollUntilComplete(token ?? '');
      if (!ok) {
        showToast('Generation timed out. Please check back shortly.', 'error');
        setSubmitting(false);
        return;
      }

      try {
        const newRes = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (newRes.ok) {
          const newData = (await newRes.json()) as TrajectoryResponse;
          const oldNames = new Set(originalStageNames.current);
          const newNames = new Set(newData.trajectory.stages.map(s => s.name));
          const added = newData.trajectory.stages.map(s => s.name).filter(n => !oldNames.has(n));
          const removed = originalStageNames.current.filter(n => !newNames.has(n));
          if (added.length > 0 || removed.length > 0) {
            setDiff({ added, removed });
            setSubmitting(false);
            return;
          }
        }
      } catch {
        // diff is optional — proceed even if it fails
      }

      router.push(RISE_HOME_URL);
    } catch {
      showToast('Could not reach the server.', 'error');
      setSubmitting(false);
    }
  }

  if (!isLoaded || loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (error || !trajectory) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8">
        <p className="mb-4 text-sm text-red-400">{error ?? 'No trajectory found.'}</p>
        <button
          onClick={() => router.push('/dashboard')}
          className="rounded-xl border border-divider px-6 py-2.5 text-sm font-medium text-text-secondary hover:border-text-muted"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const canRefine = refinementStatus?.canRefine ?? false;
  const refRemaining = refinementStatus?.refinementsRemaining ?? 0;
  const refTotal = refinementStatus?.refinementsTotal ?? 0;
  const nextRefineAt = refinementStatus?.nextRefineAt;

  return (
    <div className="px-8 py-7">
      {toast && (
        <div
          className={`fixed right-4 top-4 z-50 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.type === 'success'
              ? 'border-green-700 bg-green-900/80 text-green-300'
              : 'border-red-700 bg-red-900/80 text-red-300'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {submitting && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/70">
          <div className="mb-4 h-8 w-8 animate-spin rounded-full border-2 border-accent-cyan border-t-transparent" />
          <p className="text-sm text-accent-cyan">Generating refined trajectory…</p>
        </div>
      )}

      {/* Header */}
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text-primary">Refine Your Trajectory</h1>
          <p className="mt-0.5 text-sm text-text-secondary">
            Adjust AI instructions, reorder stages, and set skill priorities.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {(userPlan === 'rise' || userPlan === 'accelerate') && (
            <span className="rounded border border-accent-cyan/30 bg-accent-cyan/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-accent-cyan">
              {PLAN_LABEL[userPlan] ?? userPlan}
            </span>
          )}
          {refTotal > 0 && (
            <span className="text-xs text-text-muted">
              {refRemaining} of {refTotal} refinements remaining
            </span>
          )}
        </div>
      </header>

      {/* Trajectory summary strip */}
      <div className="mb-6 flex items-center gap-6 rounded-card border border-accent-cyan/20 bg-surface px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Current Trajectory</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-text-primary">{trajectory.pathName}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Match</p>
          <p className="text-sm font-bold text-accent-cyan">{trajectory.matchScorePct}%</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Stages</p>
          <p className="text-sm font-semibold text-text-primary">{stages.length}</p>
        </div>
      </div>

      {!canRefine && (
        <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <p className="text-sm text-amber-400">
            No refinements remaining.
            {nextRefineAt && ` Resets on ${new Date(nextRefineAt).toLocaleDateString()}.`}
          </p>
        </div>
      )}

      <div className="space-y-4">
        {/* AI Instructions */}
        <section className="rounded-card border border-divider bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">AI Instructions</h2>
          <textarea
            value={freeText}
            onChange={e => setFreeText(e.target.value.slice(0, 500))}
            placeholder="Tell the AI what to adjust — e.g. 'focus more on leadership roles' or 'compress the early stages'…"
            rows={4}
            className="w-full resize-none rounded-xl border border-divider bg-card px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none"
          />
          <p className="mt-1 text-right text-[10px] text-text-muted">{freeText.length}/500</p>
        </section>

        {/* Timeline */}
        <section className="rounded-card border border-divider bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">Timeline</h2>
          <div className="flex items-center gap-4">
            <input
              type="range"
              min={36}
              max={120}
              step={6}
              value={timelineMonths}
              onChange={e => setTimelineMonths(Number(e.target.value))}
              className="flex-1 accent-cyan-400"
            />
            <span className="w-20 text-right text-sm font-semibold text-accent-cyan">
              {Math.round(timelineMonths / 12)} years
            </span>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-text-muted">
            <span>3 years</span>
            <span>10 years</span>
          </div>
        </section>

        {/* Stage Order */}
        <section className="rounded-card border border-divider bg-surface p-5">
          <h2 className="mb-1 text-sm font-semibold text-text-primary">Stage Order</h2>
          <p className="mb-3 text-[10px] text-text-muted">Drag to reorder, delete (min 2), or add a custom stage</p>
          <ul className="mb-4 space-y-2">
            {stages.map((stage, i) => (
              <li
                key={stage.id}
                draggable
                onDragStart={() => onDragStart(i)}
                onDragOver={e => onDragOver(e, i)}
                onDragEnd={onDragEnd}
                className="flex cursor-grab items-center gap-3 rounded-xl border border-divider bg-card px-3 py-2.5 transition-opacity active:cursor-grabbing active:opacity-60"
              >
                <span className="select-none text-sm text-text-muted">⠿</span>
                <span className="w-5 text-xs font-bold text-text-muted">{i + 1}</span>
                <span className="flex-1 select-none text-sm text-text-primary">{stage.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => moveStageUp(i)}
                    disabled={i === 0}
                    className="px-1 text-xs text-text-muted hover:text-text-primary disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => moveStageDown(i)}
                    disabled={i === stages.length - 1}
                    className="px-1 text-xs text-text-muted hover:text-text-primary disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    onClick={() => deleteStage(i)}
                    disabled={stages.length <= 2}
                    title={stages.length <= 2 ? 'Minimum 2 stages required' : 'Remove stage'}
                    className="ml-1 px-1 text-xs text-text-muted hover:text-red-400 disabled:opacity-20"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input
              type="text"
              value={newStageName}
              onChange={e => setNewStageName(e.target.value.slice(0, 60))}
              onKeyDown={e => e.key === 'Enter' && addCustomStage()}
              placeholder="Add custom stage…"
              className="flex-1 rounded-xl border border-divider bg-card px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-cyan focus:outline-none"
            />
            <button
              onClick={addCustomStage}
              disabled={!newStageName.trim()}
              className="rounded-xl border border-divider bg-card px-4 py-2 text-xs font-semibold text-text-secondary hover:border-text-muted disabled:opacity-30"
            >
              + Add
            </button>
          </div>
        </section>

        {/* Skill Priorities */}
        {skillPriorities.length > 0 && (
          <section className="rounded-card border border-divider bg-surface p-5">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Skill Priorities</h2>
            <ul className="space-y-2">
              {skillPriorities.map(sp => (
                <li key={sp.skill} className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">{sp.skill}</span>
                  <button
                    onClick={() => toggleSkillPriority(sp.skill)}
                    className={[
                      'rounded-lg border px-3 py-1 text-xs font-semibold transition-all',
                      sp.priority === 'priority'
                        ? 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                        : 'border-divider text-text-muted hover:border-text-muted',
                    ].join(' ')}
                  >
                    {sp.priority === 'priority' ? 'Priority' : 'Normal'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Diff — shown after successful generation */}
        {diff && (
          <section className="space-y-3 rounded-card border border-divider bg-surface p-5">
            <p className="text-xs font-bold uppercase tracking-widest text-text-primary">
              Changes from Refinement
            </p>
            {diff.added.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-green-400">
                  Stages Added
                </p>
                <ul className="space-y-1">
                  {diff.added.map(n => (
                    <li key={n} className="flex items-center gap-2 text-xs text-green-300">
                      <span className="text-green-500">+</span>
                      {n}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {diff.removed.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-red-400">
                  Stages Removed
                </p>
                <ul className="space-y-1">
                  {diff.removed.map(n => (
                    <li key={n} className="flex items-center gap-2 text-xs text-red-300">
                      <span className="text-red-500">−</span>
                      {n}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              onClick={() => router.push(RISE_HOME_URL)}
              className="mt-2 w-full rounded-xl bg-accent-cyan py-2.5 text-sm font-semibold text-black hover:opacity-90"
            >
              View Updated Roadmap →
            </button>
          </section>
        )}

        {/* Action row */}
        {!diff && (
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => router.back()}
              disabled={submitting}
              className="flex-1 rounded-xl border border-divider py-3 text-sm font-semibold text-text-secondary hover:border-text-muted disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              onClick={() => void submitRefine()}
              disabled={!canRefine || submitting}
              className="flex-1 rounded-xl bg-accent-cyan py-3 text-sm font-semibold text-black hover:opacity-90 disabled:opacity-40"
            >
              Refine &amp; Generate
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
