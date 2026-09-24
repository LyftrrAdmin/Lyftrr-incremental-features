'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { TrajectoryGenerationModal } from '@/components/trajectory/TrajectoryGenerationModal';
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
  matchScorePct: number;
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
  trajectory: Trajectory | null;
  userPlan: string;
}

type SkillPriority = { skill: string; priority: 'priority' | 'normal' };

type ToastState = { msg: string; type: 'success' | 'error' } | null;

function DragHandleIcon() {
  return (
    <svg viewBox="0 0 12 20" fill="none" className="h-4 w-3 shrink-0" aria-hidden>
      {[3, 9].map((cx) =>
        [3, 10, 17].map((cy) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.4" fill="currentColor" />
        )),
      )}
    </svg>
  );
}

function ChevronIcon({ direction }: { direction: 'up' | 'down' }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={`h-3.5 w-3.5 ${direction === 'down' ? 'rotate-180' : ''}`}
      aria-hidden
    >
      <path d="M4 10l4-4 4 4" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RemoveIcon() {
  return (
    <svg viewBox="0 0 14 14" fill="none" className="h-3 w-3" aria-hidden>
      <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}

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
      // Clear any error left over from a previous run of this effect (e.g. a
      // benign abort/race as `getToken`'s identity changes across renders) —
      // otherwise a stale error can permanently mask a later successful
      // fetch, since nothing else in this effect ever clears it (DRIFT-080).
      setError(null);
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
          // `trajectory` is genuinely null when no path has been selected yet
          // (e.g. this link was reached from the paths-matches screen before
          // committing to one) — a real, honest state, not a network failure.
          // Surfacing it as "Could not reach the server." would be wrong.
          if (!data.trajectory) {
            setError('Select a trajectory before refining it.');
          } else {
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
          }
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

  // Fetches a fresh token on every iteration instead of once outside the
  // loop — 30 attempts * 2s is up to a minute of polling, which outlives a
  // Clerk session token (~60s); a token captured once would go stale partway
  // through and hit 401 unauthorized for the rest of the wait (same class of
  // bug already fixed in trajectory-paths.ts/generating/roadmap-loading —
  // this call site was missed then).
  async function pollUntilComplete(): Promise<boolean> {
    const maxAttempts = 30;
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        const freshToken = await getToken();
        if (!freshToken) continue;
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/status`, {
          headers: { Authorization: `Bearer ${freshToken}` },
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
      const ok = await pollUntilComplete();
      if (!ok) {
        showToast('Generation timed out. Please check back shortly.', 'error');
        setSubmitting(false);
        return;
      }

      // Fetch updated trajectory and compute stage diff before navigating.
      // Fresh token again here, not the one captured at the top of this
      // function — pollUntilComplete above can run for up to a minute, long
      // enough on its own to outlive that original token.
      try {
        const freshToken = await getToken();
        const newRes = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
          headers: { Authorization: `Bearer ${freshToken}` },
        });
        if (newRes.ok) {
          const newData = (await newRes.json()) as TrajectoryResponse;
          if (newData.trajectory) {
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
      <div className="flex min-h-screen items-center justify-center bg-dash-header-bg">
        <p className="font-outfit text-sm text-dash-text-faint">Loading…</p>
      </div>
    );
  }

  if (error || !trajectory) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-dash-header-bg px-6">
        <p className="font-outfit text-sm text-dash-text-faint">{error ?? 'No trajectory found.'}</p>
        <button
          onClick={() => router.push('/trajectory/matches')}
          className="flex h-[46px] items-center justify-center rounded-[10px] border border-dash-outline-border px-6 font-outfit text-sm font-medium text-auth-text transition-colors hover:border-white/40"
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
    <div className="relative min-h-screen bg-dash-header-bg">
      {/* Ambient shades — matches trajectory/matches & trajectory/detail */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-65px] top-[726px] h-[553px] w-[553px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
      </div>

      <div className="relative mx-auto w-full max-w-[1400px] px-4 pb-16 pt-[53px] sm:px-6 lg:px-8">
        {toast && (
          <div
            className={[
              'fixed right-4 top-4 z-50 rounded-[10px] border px-4 py-3 font-outfit text-sm font-medium shadow-lg',
              toast.type === 'success'
                ? 'border-dash-success-green/30 bg-dash-badge-green-bg text-dash-success-green'
                : 'border-accent-red/30 bg-accent-red/10 text-accent-red',
            ].join(' ')}
          >
            {toast.msg}
          </div>
        )}

        {submitting && (
          <TrajectoryGenerationModal
            title="Refining Your Trajectory"
            message="Applying your changes and rebuilding your roadmap..."
          />
        )}

        <header className="animate-fade-up mb-8 flex items-start justify-between gap-4">
          <div>
            <h1 className="font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-auth-text">
              Refine Your Trajectory
            </h1>
            {(userPlan === 'rise' || userPlan === 'accelerate') && (
              <span className="mt-3 inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-[8.09px] bg-dash-tag-teal-bg px-3">
                <span className="font-outfit text-[13px] font-semibold uppercase tracking-widest text-dash-tag-teal-text">
                  {userPlan === 'rise' ? 'Rise' : 'Accelerate'}
                </span>
              </span>
            )}
          </div>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="flex-1 space-y-5 lg:w-2/3">
            {!canRefine && (
              <div className="animate-fade-up rounded-[16px] border border-dash-tag-gold-bg bg-dash-tag-gold-bg/60 px-5 py-4">
                <p className="font-outfit text-sm text-dash-tag-gold-text">
                  {refRemaining === 0
                    ? 'No refinements remaining.'
                    : "You're in the cooldown period after your last refinement."}
                  {nextRefineAt && ` Resets on ${new Date(nextRefineAt).toLocaleDateString()}.`}
                </p>
              </div>
            )}

            <section className="animate-fade-up rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                AI Refinement
              </h2>
              <textarea
                value={freeText}
                onChange={e => setFreeText(e.target.value.slice(0, 500))}
                placeholder="Tell the AI what to adjust…"
                rows={4}
                className="mt-4 w-full resize-none rounded-[14px] border border-dash-input-border bg-dash-input-bg px-4 py-3 font-urbanist text-[14px] text-auth-text placeholder:text-dash-placeholder focus:border-brand-cyan focus:outline-none"
              />
              <p className="mt-1 text-right font-outfit text-[11px] text-dash-text-faint">{freeText.length}/500</p>
            </section>

            <section className="animate-fade-up rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                Timeline
              </h2>
              <div className="mt-5 flex items-center gap-4">
                <div className="relative h-[6px] flex-1 rounded-[100px] bg-dash-slider-track">
                  <div
                    className="absolute h-full rounded-[100px] bg-brand-green"
                    style={{ width: `${((timelineMonths - 36) / (120 - 36)) * 100}%` }}
                  />
                  <input
                    type="range"
                    min={36}
                    max={120}
                    step={6}
                    value={timelineMonths}
                    onChange={e => setTimelineMonths(Number(e.target.value))}
                    className="absolute inset-0 h-full w-full appearance-none bg-transparent [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-brand-green [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-brand-green"
                  />
                </div>
                <span className="w-20 shrink-0 text-right font-outfit text-[16px] font-medium text-brand-green">
                  {Math.round(timelineMonths / 12)} years
                </span>
              </div>
              <div className="mt-2 flex justify-between font-outfit text-[12px] text-dash-slider-label">
                <span>3 years</span>
                <span>10 years</span>
              </div>
            </section>

            <section className="animate-fade-up rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                Stage Order
              </h2>
              <p className="mt-1 font-outfit text-[13px] text-dash-text-role">
                Reorder, delete (min 2), or add custom stages
              </p>
              <ul className="mt-4 space-y-2">
                {stages.map((stage, i) => (
                  <li
                    key={stage.id}
                    draggable
                    onDragStart={() => onDragStart(i)}
                    onDragOver={e => onDragOver(e, i)}
                    onDragEnd={onDragEnd}
                    className="flex cursor-grab items-center gap-3 rounded-[14px] border border-dash-card-border bg-dash-commitment-tile-bg px-4 py-3 transition-opacity active:cursor-grabbing active:opacity-60"
                  >
                    <span className="text-dash-text-role">
                      <DragHandleIcon />
                    </span>
                    <span className="w-5 shrink-0 font-outfit text-[13px] font-semibold text-dash-text-faint">
                      {i + 1}
                    </span>
                    <span className="flex-1 select-none font-outfit text-[14px] text-auth-text">
                      {stage.name}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => moveStageUp(i)}
                        disabled={i === 0}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-dash-text-role transition-colors hover:text-white disabled:opacity-25"
                        aria-label="Move stage up"
                      >
                        <ChevronIcon direction="up" />
                      </button>
                      <button
                        onClick={() => moveStageDown(i)}
                        disabled={i === stages.length - 1}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-dash-text-role transition-colors hover:text-white disabled:opacity-25"
                        aria-label="Move stage down"
                      >
                        <ChevronIcon direction="down" />
                      </button>
                      <button
                        onClick={() => deleteStage(i)}
                        disabled={stages.length <= 2}
                        title={stages.length <= 2 ? 'Minimum 2 stages required' : 'Remove stage'}
                        className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-dash-text-role transition-colors hover:text-accent-red disabled:opacity-20"
                        aria-label="Remove stage"
                      >
                        <RemoveIcon />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={newStageName}
                  onChange={e => setNewStageName(e.target.value.slice(0, 60))}
                  onKeyDown={e => e.key === 'Enter' && addCustomStage()}
                  placeholder="Add custom stage…"
                  className="flex-1 rounded-[12px] border border-dash-input-border bg-dash-input-bg px-4 py-2.5 font-urbanist text-[14px] text-auth-text placeholder:text-dash-placeholder focus:border-brand-cyan focus:outline-none"
                />
                <button
                  onClick={addCustomStage}
                  disabled={!newStageName.trim()}
                  className="rounded-[12px] bg-dash-view-profile-bg px-4 py-2.5 font-outfit text-[13px] font-semibold text-dash-view-profile-text transition-colors hover:text-white disabled:opacity-30"
                >
                  + Add
                </button>
              </div>
            </section>

            {skillPriorities.length > 0 && (
              <section className="animate-fade-up rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Skill Priorities
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {skillPriorities.map((sp) => (
                    <li key={sp.skill} className="flex items-center justify-between">
                      <span className="font-outfit text-[14px] text-dash-text-body">{sp.skill}</span>
                      <button
                        onClick={() => toggleSkillPriority(sp.skill)}
                        className={[
                          'rounded-[8px] px-3 py-1 font-outfit text-[12px] font-semibold transition-colors',
                          sp.priority === 'priority'
                            ? 'bg-brand-green/10 text-brand-green'
                            : 'bg-dash-option-unselected-bg text-dash-text-dim hover:text-dash-text-strong',
                        ].join(' ')}
                      >
                        {sp.priority === 'priority' ? 'Priority' : 'Normal'}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {diff && (
              <section className="animate-fade-up space-y-4 rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <p className="font-outfit text-[13px] font-semibold uppercase tracking-widest text-auth-text">
                  Changes from refinement
                </p>
                {diff.added.length > 0 && (
                  <div>
                    <p className="mb-1.5 font-outfit text-[11px] font-semibold uppercase tracking-wider text-dash-success-green">
                      Stages added
                    </p>
                    <ul className="space-y-1">
                      {diff.added.map(n => (
                        <li key={n} className="flex items-center gap-2 font-outfit text-[13px] text-dash-success-green">
                          <span>+</span>{n}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {diff.removed.length > 0 && (
                  <div>
                    <p className="mb-1.5 font-outfit text-[11px] font-semibold uppercase tracking-wider text-accent-red">
                      Stages removed
                    </p>
                    <ul className="space-y-1">
                      {diff.removed.map(n => (
                        <li key={n} className="flex items-center gap-2 font-outfit text-[13px] text-accent-red">
                          <span>−</span>{n}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <button
                  onClick={() => router.push('/trajectory/summary')}
                  className="mt-2 flex h-[46px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-auth-btn font-outfit text-sm font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text"
                >
                  View Updated Roadmap →
                </button>
              </section>
            )}

            {!diff && (
              <div className="flex gap-3">
                <button
                  onClick={() => router.back()}
                  disabled={submitting}
                  className="flex-1 rounded-[10px] border border-dash-outline-border py-3 font-outfit text-sm font-semibold text-auth-text transition-colors hover:border-white/40 disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void submitRefine()}
                  disabled={!canRefine || submitting}
                  className="flex-1 rounded-[10px] bg-auth-btn py-3 font-outfit text-sm font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Refine &amp; Generate
                </button>
              </div>
            )}
          </div>

          <div className="lg:w-1/3">
            <div className="sticky top-[4.5rem] animate-fade-up rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                Live Preview
              </h2>

              <div className="mt-5">
                <p className="font-outfit text-[14px] text-dash-text-role">Current Trajectory</p>
                <p className="mt-1 font-outfit text-[16px] font-medium text-auth-text">{trajectory.pathName}</p>
                <p className="font-outfit text-[24px] font-medium leading-tight text-brand-green">
                  {trajectory.matchScorePct}% match
                </p>
              </div>

              <div className="mt-5 h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

              <div className="mt-5">
                <p className="mb-2 font-outfit text-[14px] text-dash-text-role">Stages</p>
                <ul className="space-y-1.5">
                  {stages.map((s, i) => (
                    <li key={s.id} className="flex gap-2 font-outfit text-[13px] text-dash-text-body">
                      <span className="text-dash-text-faint">{i + 1}.</span>
                      <span>{s.name}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

              <p className="mt-4 font-outfit text-[13px] text-dash-text-role">
                Refinements remaining:{' '}
                <span className="font-semibold text-auth-text">
                  {refIsUnlimited ? 'Unlimited' : `${refRemaining} of ${refTotal}`}
                </span>
                {!refIsUnlimited && refTotal > 0 && (
                  <span className="text-dash-text-faint"> (per month for Rise tier)</span>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
