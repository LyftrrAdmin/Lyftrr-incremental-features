'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

interface StageItem {
  id: string;
  number: number;
  name: string;
  skills: { name: string; status: string }[];
}

interface Trajectory {
  id: string;
  pathName: string;
  matchScorePct?: number;
  stages: StageItem[];
}

interface RefinementStatus {
  canRefine: boolean;
  /** When true, ignore the counts below and render "Unlimited" (Accelerate). */
  isUnlimited: boolean;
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

export default function TrajectoryRefinePage() {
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
  // Snapshot of stages at page load — used for diff so user edits don't pollute the comparison
  const originalStageNames = useRef<string[]>([]);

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
          const data = (await refRes.json()) as RefinementStatus;
          setRefinementStatus(data);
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

  const dragIndex = useRef<number | null>(null);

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
    setStages(prev => {
      if (prev.length <= 2) return prev;
      return prev.filter((_, i) => i !== index);
    });
  }

  const [newStageName, setNewStageName] = useState('');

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
          : p
      )
    );
  }

  async function pollUntilComplete(token: string): Promise<boolean> {
    const maxAttempts = 30;
    for (let i = 0; i < maxAttempts; i++) {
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
      const body: Record<string, unknown> = {
        freeTextRequest: freeText.trim() || undefined,
        timelineMonths,
        stages: stages.map(s => ({ id: s.id, name: s.name })),
        skillPriorities,
        resetToOriginal: false,
      };

      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/refine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(j.error ?? 'Refinement failed.', 'error');
        setSubmitting(false);
        return;
      }

      // Job is enqueued — poll until trajectory generation is complete
      const ok = await pollUntilComplete(token ?? '');
      if (!ok) {
        showToast('Generation timed out. Please check back shortly.', 'error');
        setSubmitting(false);
        return;
      }

      // Fetch updated trajectory and compute stage diff before navigating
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
            return; // Show diff banner first; user clicks "Continue" to navigate
          }
        }
      } catch {
        // diff is optional — proceed to navigate even if it fails
      }

      router.push('/trajectory/summary');
    } catch {
      showToast('Could not reach the server.', 'error');
      setSubmitting(false);
    }
  }

  if (!isLoaded || loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading…</p>
      </div>
    );
  }

  if (error || !trajectory) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <p className="text-sm text-red-400 mb-4">{error ?? 'No trajectory found.'}</p>
        <button
          onClick={() => router.push('/trajectory/options')}
          className="px-6 py-3 border border-zinc-700 text-zinc-300 rounded-xl hover:border-zinc-500"
        >
          Go Back
        </button>
      </div>
    );
  }

  const canRefine = refinementStatus?.canRefine ?? false;
  const refIsUnlimited = refinementStatus?.isUnlimited ?? false;
  const refRemaining = refinementStatus?.refinementsRemaining ?? 0;
  const refTotal = refinementStatus?.refinementsTotal ?? 0;
  const nextRefineAt = refinementStatus?.nextRefineAt;

  return (
    <div className="px-6 py-10">
      <div className="mx-auto max-w-5xl">
        {toast && (
          <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl text-sm font-medium shadow-lg ${toast.type === 'success' ? 'bg-green-900/80 text-green-300 border border-green-700' : 'bg-red-900/80 text-red-300 border border-red-700'}`}>
            {toast.msg}
          </div>
        )}

        {submitting && (
          <div className="fixed inset-0 z-50 bg-black/70 flex flex-col items-center justify-center">
            <div className="w-8 h-8 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-sm text-accent-cyan">Generating refined trajectory…</p>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-6">
          <div className="flex-1 lg:w-2/3 space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-white mb-1">Refine Your Trajectory</h1>
                {(userPlan === 'rise' || userPlan === 'accelerate') && (
                  <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-accent-cyan bg-accent-cyan/10 border border-accent-cyan/30 rounded px-2 py-0.5">
                    {userPlan === 'rise' ? 'Rise' : 'Accelerate'}
                  </span>
                )}
              </div>
            </div>

            {!canRefine && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                <p className="text-sm text-amber-400">
                  {refRemaining === 0
                    ? 'No refinements remaining.'
                    : "You're in the cooldown period after your last refinement."}
                  {nextRefineAt && ` Resets on ${new Date(nextRefineAt).toLocaleDateString()}.`}
                </p>
              </div>
            )}

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-bold text-white mb-3">AI Refinement</h2>
              <textarea
                value={freeText}
                onChange={e => setFreeText(e.target.value.slice(0, 500))}
                placeholder="Tell the AI what to adjust…"
                rows={4}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-600 resize-none focus:outline-none focus:border-accent-cyan"
              />
              <p className="text-right text-[10px] text-zinc-600 mt-1">{freeText.length}/500</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-bold text-white mb-3">Timeline</h2>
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
                <span className="text-sm font-semibold text-accent-cyan w-20 text-right">
                  {Math.round(timelineMonths / 12)} years
                </span>
              </div>
              <div className="flex justify-between text-[10px] text-zinc-600 mt-1">
                <span>3 years</span>
                <span>10 years</span>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-bold text-white mb-1">Stage Order</h2>
              <p className="text-[10px] text-zinc-500 mb-3">Reorder, delete (min 2), or add custom stages</p>
              <ul className="space-y-2 mb-4">
                {stages.map((stage, i) => (
                  <li
                    key={stage.id}
                    draggable
                    onDragStart={() => onDragStart(i)}
                    onDragOver={e => onDragOver(e, i)}
                    onDragEnd={onDragEnd}
                    className="flex items-center gap-3 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 cursor-grab active:cursor-grabbing active:opacity-60 transition-opacity"
                  >
                    <span className="text-zinc-600 text-sm select-none">⠿</span>
                    <span className="text-xs font-bold text-zinc-500 w-4">{i + 1}</span>
                    <span className="text-sm text-zinc-300 flex-1 select-none">{stage.name}</span>
                    <div className="flex gap-1 items-center">
                      <button
                        onClick={() => moveStageUp(i)}
                        disabled={i === 0}
                        className="text-zinc-500 hover:text-white disabled:opacity-30 text-xs px-1"
                      >
                        ↑
                      </button>
                      <button
                        onClick={() => moveStageDown(i)}
                        disabled={i === stages.length - 1}
                        className="text-zinc-500 hover:text-white disabled:opacity-30 text-xs px-1"
                      >
                        ↓
                      </button>
                      <button
                        onClick={() => deleteStage(i)}
                        disabled={stages.length <= 2}
                        title={stages.length <= 2 ? 'Minimum 2 stages required' : 'Remove stage'}
                        className="text-zinc-600 hover:text-red-400 disabled:opacity-20 text-xs px-1 ml-1"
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
                  className="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-accent-cyan"
                />
                <button
                  onClick={addCustomStage}
                  disabled={!newStageName.trim()}
                  className="px-3 py-2 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-30 text-white text-xs font-semibold rounded-lg"
                >
                  + Add
                </button>
              </div>
            </div>

            {skillPriorities.length > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
                <h2 className="text-sm font-bold text-white mb-3">Skill Priorities</h2>
                <ul className="space-y-2">
                  {skillPriorities.map((sp) => (
                    <li key={sp.skill} className="flex items-center justify-between">
                      <span className="text-sm text-zinc-300">{sp.skill}</span>
                      <button
                        onClick={() => toggleSkillPriority(sp.skill)}
                        className={[
                          'text-xs font-semibold px-3 py-1 rounded-lg border transition-all',
                          sp.priority === 'priority'
                            ? 'bg-accent-cyan/10 border-accent-cyan/40 text-accent-cyan'
                            : 'border-zinc-700 text-zinc-500 hover:border-zinc-500',
                        ].join(' ')}
                      >
                        {sp.priority === 'priority' ? 'Priority' : 'Normal'}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {diff && (
              <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-white">Changes from refinement</p>
                {diff.added.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold text-green-400 uppercase tracking-wider mb-1">Stages added</p>
                    <ul className="space-y-1">
                      {diff.added.map(n => (
                        <li key={n} className="text-xs text-green-300 flex items-center gap-2">
                          <span className="text-green-500">+</span>{n}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {diff.removed.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold text-red-400 uppercase tracking-wider mb-1">Stages removed</p>
                    <ul className="space-y-1">
                      {diff.removed.map(n => (
                        <li key={n} className="text-xs text-red-300 flex items-center gap-2">
                          <span className="text-red-500">−</span>{n}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <button
                  onClick={() => router.push('/trajectory/summary')}
                  className="w-full py-2.5 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm mt-2"
                >
                  View Updated Roadmap →
                </button>
              </div>
            )}

            {!diff && (
            <div className="flex gap-3">
              <button
                onClick={() => router.back()}
                disabled={submitting}
                className="flex-1 py-3 border border-zinc-700 text-zinc-300 rounded-xl hover:border-zinc-500 text-sm font-semibold disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                onClick={() => void submitRefine()}
                disabled={!canRefine || submitting}
                className="flex-1 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm disabled:opacity-40"
              >
                Refine &amp; Generate
              </button>
            </div>
            )}
          </div>

          <div className="lg:w-1/3">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 sticky top-[4.5rem]">
              <h2 className="text-sm font-bold text-white mb-4">Live Preview</h2>
              <div className="mb-4">
                <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Current Trajectory</p>
                <p className="text-sm font-semibold text-white">{trajectory.pathName}</p>
                {typeof trajectory.matchScorePct === 'number' && (
                  <p className="text-accent-cyan text-sm font-bold">{trajectory.matchScorePct}% match</p>
                )}
              </div>
              <div className="mb-4">
                <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-2">Stages</p>
                <ul className="space-y-1">
                  {stages.map((s, i) => (
                    <li key={s.id} className="text-xs text-zinc-400 flex gap-2">
                      <span className="text-zinc-600">{i + 1}.</span>
                      <span>{s.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border-t border-zinc-800 pt-3">
                <p className="text-[10px] text-zinc-500">
                  Refinements remaining:{' '}
                  <span className="text-white font-semibold">
                    {refIsUnlimited ? 'Unlimited' : `${refRemaining} of ${refTotal}`}
                  </span>
                  {!refIsUnlimited && refTotal > 0 && (
                    <span className="text-zinc-600"> (per month for Rise tier)</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
