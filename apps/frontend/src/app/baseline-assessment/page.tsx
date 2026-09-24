'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/clerk-react';
import {
  BASELINE_SITTING_QUESTION_CAP,
  baselineCappedCopy,
  baselineCurrentFallbackCopy,
  baselineOriginCopy,
  baselineRoleMapDraftCopy,
  baselineUnavailableCopy,
  fetchNextBaselineQuestion,
  submitBaselineAnswer,
  type NextBaselineQuestion,
} from '@/lib/baseline-questionnaire';

// 'capped' is a pause, not a finish: there is more to ask but this sitting has
// had its share. It needs its own state because the generic `else` branch would
// otherwise render it as the unavailable card, turning a deliberate stopping
// point into what looks like a failure.
type LoadState =
  | 'loading'
  | 'question'
  | 'complete'
  | 'capped'
  | 'unavailable'
  | 'error';

// The AI-generated BARS ladder always has exactly 3 real anchors (levels 1-3) —
// "haven't used it" is never one of them, so it's a UI-only 4th choice that
// submits level 0 directly (the backend/AI already accept 0 as a valid score).
const HAVENT_USED_LEVEL = 0;
const HAVENT_USED_OPTION = { level: HAVENT_USED_LEVEL, statement: "Haven't used it" };

export default function BaselineAssessmentPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [question, setQuestion] = useState<Extract<NextBaselineQuestion, { status: 'question' }> | null>(
    null,
  );
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Counts answers given in THIS sitting only — used solely for the sitting
  // cap, never for progress display (that comes from the server-derived
  // resolvedCount). The backend keeps no session state, so this count exists
  // only here.
  const [answeredCount, setAnsweredCount] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [remainingAtCap, setRemainingAtCap] = useState(0);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const unavailableCopy = baselineUnavailableCopy(unavailableReason);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const loadNext = useCallback(async (signal?: AbortSignal) => {
    setLoadState('loading');
    setSelectedLevel(null);
    try {
      const next = await fetchNextBaselineQuestion(signal);
      if (signal?.aborted) return;
      if (next.status === 'question') {
        setQuestion(next);
        // Pre-select the resume-derived suggestion, if any — Next accepts it
        // as-is, or the Riser can pick a different option to correct it.
        setSelectedLevel(next.suggestedLevel ?? null);
        setLoadState('question');
      } else if (next.status === 'complete') {
        setQuestion(null);
        setLoadState('complete');
      } else {
        setQuestion(null);
        setUnavailableReason(next.reason ?? null);
        setLoadState('unavailable');
      }
    } catch {
      if (signal?.aborted) return;
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void loadNext(ac.signal);
    return () => ac.abort();
  }, [isLoaded, isSignedIn, loadNext]);

  useEffect(() => {
    if (loadState === 'complete') {
      router.push('/roadmap-loading');
    }
  }, [loadState, router]);

  const handleNext = async () => {
    if (!question || selectedLevel === null) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await submitBaselineAnswer(question.skillKey, selectedLevel);
      if (result.status !== 'ok') {
        setSubmitError('Could not save that answer. Try Next again.');
        return;
      }
      setAnsweredCount((n) => n + 1);
    } catch {
      setSubmitError('Could not save that answer. Try Next again.');
      return;
    } finally {
      setSubmitting(false);
    }

    // Pause the sitting once it has covered its share, but only when the
    // backend says there is genuinely more in the pool. A career switch can put
    // every goal-role skill in the pool at once, and a 16-question run gets
    // abandoned rather than finished.
    //
    // The cap is enforced here because it can only be enforced here: the
    // backend re-derives the next question from (expected, known) on every call
    // and keeps no session state, so the count of answers given *just now*
    // exists only on this page.
    const answeredNow = answeredCount + 1;
    if (question.moreThanOneSitting && answeredNow >= BASELINE_SITTING_QUESTION_CAP) {
      setRemainingAtCap(question.remainingCount);
      setQuestion(null);
      setLoadState('capped');
      return;
    }

    await loadNext();
  };

  if (!isLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-dash-header-bg">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-screen items-center justify-center bg-dash-header-bg">
        <p className="text-sm text-text-secondary">Sign in to continue your skill assessment.</p>
      </div>
    );
  }

  // Both server-derived (resolvedCount/totalExpected come from a fresh,
  // stateless recompute against user_skills on every call) so progress stays
  // correct even after a remount — unlike a client-accumulated counter, which
  // would reset to 0 and understate an in-progress session.
  const totalSteps = question ? question.totalExpected : 0;
  const currentStep = question ? question.resolvedCount + 1 : 0;

  const options = question
    ? [HAVENT_USED_OPTION, ...[...question.ladder.anchors].sort((a, b) => a.level - b.level)]
    : [];

  // Null unless the backend flagged the skill map as drafted — a caveat on a
  // working questionnaire, so it stays out of the unavailable card's styling.
  const roleMapDraftNotice = question
    ? baselineRoleMapDraftCopy(question.roleMapDraft, question.roleTitle)
    : null;

  // Why this skill is being asked about. A readiness check asks about things the
  // Riser may never have done, which reads as irrelevance unless the question
  // explains itself. Null when the backend sends no origin — i.e. with the
  // feature off — so nothing renders.
  const originNotice = question
    ? baselineOriginCopy(question.origin, question.targetRoleTitle)
    : null;

  // Said out loud when the check is about the current role after all, so a Riser
  // expecting goal-role questions is not left guessing.
  const currentFallbackNotice = question
    ? baselineCurrentFallbackCopy(question.poolSource, question.targetRoleTitle)
    : null;

  const handleOptionsKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) return;
    event.preventDefault();

    if (event.key === 'Enter') {
      if (selectedLevel !== null && !submitting) void handleNext();
      return;
    }

    const focusedIndex = optionRefs.current.findIndex((el) => el === document.activeElement);
    const currentIndex =
      focusedIndex !== -1 ? focusedIndex : options.findIndex((option) => option.level === selectedLevel);
    const delta = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex =
      currentIndex === -1 ? 0 : Math.min(options.length - 1, Math.max(0, currentIndex + delta));
    const nextOption = options[nextIndex];
    if (!nextOption) return;
    setSelectedLevel(nextOption.level);
    optionRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="relative min-h-[calc(100vh-74px)] overflow-hidden bg-dash-header-bg">
      {/* Centers the card via flex layout instead of the Figma export's
          absolute left/top offsets, which only lined up at one exact canvas
          width and otherwise left the card stranded with a large empty gap
          around it. The decorative glows below are intentionally left at
          their fixed Figma offsets — purely ambient background bleed, not
          meant to track the card's position. */}
      <div className="relative mx-auto flex min-h-[calc(100vh-74px)] w-full max-w-[1440px] items-center justify-center px-4 py-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5336.png"
          alt=""
          className="pointer-events-none absolute left-[1040px] top-[63px] z-0 h-[363px] w-[363px] max-w-none origin-center scale-[1.75] opacity-100"
          aria-hidden
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5338.png"
          alt=""
          className="pointer-events-none absolute left-[844px] top-[580px] z-0 h-[511px] w-[511px] max-w-none origin-center scale-[1.75] opacity-100"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-[-65px] top-[565px] z-0 h-[511px] w-[511px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]"
          aria-hidden
        />

        <section className="relative z-10 flex min-h-[500px] w-[761px] max-w-[calc(100%-32px)] flex-col overflow-hidden rounded-[30px] border-0 bg-dash-panel-bg">
          <div className="relative z-10 flex w-[681px] max-w-[calc(100%-80px)] flex-col gap-10 px-[40px] py-[40px]">
            {question && (
              <div
                className="flex h-[4px] w-[681px] max-w-full gap-2"
                role="progressbar"
                aria-valuenow={currentStep}
                aria-valuemin={1}
                aria-valuemax={totalSteps}
                aria-label={`Skill ${currentStep} of ${totalSteps}`}
              >
                {Array.from({ length: totalSteps }, (_, i) => (
                  <div
                    key={i}
                    className={`h-[4px] flex-1 rounded-[100px] ${
                      i < currentStep ? 'brand-gradient-bg' : 'bg-auth-progress-off'
                    }`}
                  />
                ))}
              </div>
            )}

            {loadState === 'loading' && (
              <p className="py-16 text-center text-sm text-dash-select-placeholder">Loading your next question…</p>
            )}

            {loadState === 'unavailable' && (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <p className="text-sm text-dash-select-placeholder">
                  {unavailableCopy.message}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {unavailableCopy.fixHref && (
                    <button
                      type="button"
                      onClick={() =>
                        router.push(unavailableCopy.fixHref as string)
                      }
                      className="rounded-[10px] border border-dash-card-border px-5 py-3 text-sm font-medium text-dash-text-heading transition-opacity hover:opacity-90"
                    >
                      {unavailableCopy.fixLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadNext()}
                    className="rounded-[10px] border border-dash-card-border px-5 py-3 text-sm font-medium text-dash-text-heading transition-opacity hover:opacity-90"
                  >
                    Try again
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push('/roadmap-loading')}
                    className="rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
                  >
                    Continue to roadmap
                  </button>
                </div>
              </div>
            )}

            {loadState === 'capped' && (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <p className="font-outfit text-[16px] font-medium text-dash-text-heading">
                  Your readiness score is ready.
                </p>
                <p className="text-sm text-dash-select-placeholder">
                  {baselineCappedCopy(remainingAtCap)}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => router.push('/roadmap-loading')}
                    className="rounded-[10px] border border-dash-card-border px-5 py-3 text-sm font-medium text-dash-text-heading transition-opacity hover:opacity-90"
                  >
                    Finish for now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      // Reset the sitting's counter, not the answers: the
                      // backend reads what is already saved in user_skills, so
                      // continuing simply starts a fresh sitting over whatever
                      // is still unknown.
                      setAnsweredCount(0);
                      void loadNext();
                    }}
                    className="rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
                  >
                    Keep going
                  </button>
                </div>
              </div>
            )}

            {loadState === 'error' && (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <p className="text-sm text-dash-select-placeholder">Something went wrong loading your assessment.</p>
                <button
                  type="button"
                  onClick={() => void loadNext()}
                  className="rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  Try again
                </button>
              </div>
            )}

            {loadState === 'question' && question && (
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  {question.roleTitle && (
                    <p className="font-outfit text-[13px] font-medium tracking-normal text-dash-text-quiet">
                      As a {question.roleTitle}
                    </p>
                  )}
                  <h1 className="flex w-[681px] max-w-full items-center font-outfit text-[20px] font-medium leading-tight tracking-normal text-dash-text-heading">
                    How would you rate yourself in {question.ladder.skillLabel}?
                  </h1>
                  {originNotice && (
                    <p className="font-outfit text-[13px] text-dash-text-quiet">
                      {originNotice}
                    </p>
                  )}
                  {question.suggestedLevel !== null && (
                    <p className="font-outfit text-[13px] text-dash-text-quiet">
                      Pre-filled from your resume — tap Next to accept, or choose a different option.
                    </p>
                  )}
                </div>

                {currentFallbackNotice && (
                  <p className="font-outfit text-[13px] leading-snug text-dash-text-quiet">
                    {currentFallbackNotice}
                  </p>
                )}

                {roleMapDraftNotice && (
                  <p className="font-outfit text-[13px] leading-snug text-dash-text-quiet">
                    {roleMapDraftNotice}{' '}
                    <button
                      type="button"
                      onClick={() => router.push('/dashboardprofile')}
                      className="underline underline-offset-2 transition-opacity hover:opacity-90"
                    >
                      Update my role
                    </button>
                  </p>
                )}

                <div
                  className="flex w-[681px] max-w-full flex-col gap-6"
                  role="radiogroup"
                  aria-label={`How would you rate yourself in ${question.ladder.skillLabel}?`}
                  onKeyDown={handleOptionsKeyDown}
                >
                  {options.map((option, index) => {
                    const selected = selectedLevel === option.level;
                    return (
                      <div
                        key={option.level}
                        className={`box-border w-[680px] max-w-full rounded-[20px] p-px ${
                          selected
                            ? 'brand-gradient-bg'
                            : 'bg-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          ref={(el) => {
                            optionRefs.current[index] = el;
                          }}
                          onClick={() => setSelectedLevel(option.level)}
                          className="flex min-h-[65px] w-full items-center rounded-[19px] bg-dash-insight-tag-bg px-4 py-4 text-left transition-colors hover:bg-dash-card-hover-bg"
                        >
                          <span className="flex min-w-0 items-center gap-4">
                            <span
                              className={`relative flex h-5 w-5 shrink-0 rounded-[10px] ${
                                selected
                                  ? 'brand-gradient-bg shadow-[0px_4px_20px_0px_rgba(0,0,0,0.06)]'
                                  : 'bg-white/10'
                              }`}
                              aria-hidden
                            >
                              {selected ? (
                                <span className="absolute left-[3px] top-[3px] h-3.5 w-3.5 rounded-[10px] bg-white" />
                              ) : null}
                            </span>
                            <span className="min-w-0 font-outfit text-[15px] font-medium leading-snug tracking-normal text-dash-radio-label">
                              {option.statement}
                            </span>
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {loadState === 'question' && (
            <div className="relative z-10 mt-auto flex min-h-[91px] w-full flex-col items-center justify-center gap-2 rounded-b-[30px] border-0 bg-dash-footer-bg px-4 py-3 shadow-none">
              {submitError && (
                <p className="text-center font-outfit text-[13px] text-dash-badge-red">{submitError}</p>
              )}
              <button
                type="button"
                disabled={selectedLevel === null || submitting}
                onClick={() => void handleNext()}
                className="box-border inline-flex h-[50px] w-[246px] items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 text-center font-outfit text-[16px] font-medium tracking-normal text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {submitting ? 'Saving…' : 'Next Skill'}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
