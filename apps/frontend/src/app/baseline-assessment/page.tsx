'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  fetchNextBaselineQuestion,
  submitBaselineAnswer,
  type NextBaselineQuestion,
} from '@/lib/baseline-questionnaire';

/** 0 = "haven't used it" per the design doc; 1-3 come from the AI-generated ladder. */
const NOT_USED_LEVEL = 0;

type LoadState = 'loading' | 'question' | 'complete' | 'unavailable' | 'error';

export default function BaselineAssessmentPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [question, setQuestion] = useState<Extract<NextBaselineQuestion, { status: 'question' }> | null>(
    null,
  );
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // remainingCount reflects items left in a single plan-session batch, not the
  // whole session (each call here serves exactly one) — so progress is tracked
  // by how many questions this session has actually answered, not that field.
  const [answeredCount, setAnsweredCount] = useState(0);

  const loadNext = useCallback(async (signal?: AbortSignal) => {
    setLoadState('loading');
    setSelectedLevel(null);
    try {
      const next = await fetchNextBaselineQuestion(signal);
      if (signal?.aborted) return;
      if (next.status === 'question') {
        setQuestion(next);
        setLoadState('question');
      } else if (next.status === 'complete') {
        setQuestion(null);
        setLoadState('complete');
      } else {
        setQuestion(null);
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
      router.push('/trajectory/generating');
    }
  }, [loadState, router]);

  const handleNext = async () => {
    if (!question || selectedLevel === null) return;
    setSubmitting(true);
    try {
      await submitBaselineAnswer(question.skillKey, selectedLevel);
      setAnsweredCount((n) => n + 1);
    } catch {
      // Fall through to loadNext regardless — it re-derives state from
      // user_skills either way, so a failed submit just re-asks the same
      // question rather than silently advancing.
    } finally {
      setSubmitting(false);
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

  const totalSteps = question ? Math.max(question.totalExpected, answeredCount + 1) : 0;
  const currentStep = answeredCount + 1;

  const options =
    question
      ? [
          { level: NOT_USED_LEVEL, statement: "I haven't used this skill" },
          ...[...question.ladder.anchors].sort((a, b) => a.level - b.level),
        ]
      : [];

  return (
    <div className="relative min-h-screen overflow-hidden bg-dash-header-bg">
      <DashboardTopBar />

      <div className="relative mx-auto min-h-[1100px] w-full max-w-[1440px]">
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
          className="pointer-events-none absolute left-[-65px] top-[565px] z-0 h-[511px] w-[511px] rounded-full bg-[#33434A] opacity-100 blur-[160px]"
          aria-hidden
        />

        <section className="absolute left-[340px] top-[178px] z-10 flex min-h-[500px] w-[761px] max-w-[calc(100%-32px)] flex-col overflow-hidden rounded-[30px] border-0 bg-[#12171E]">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-full rounded-t-[30px] border border-b-0 border-[#5B5B5B]"
            aria-hidden
          />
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
              <p className="py-16 text-center text-sm text-[#93A9A2]">Loading your next question…</p>
            )}

            {loadState === 'unavailable' && (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <p className="text-sm text-[#93A9A2]">
                  We couldn&apos;t generate your next question right now.
                </p>
                <button
                  type="button"
                  onClick={() => void loadNext()}
                  className="rounded-[10px] bg-[#064655] px-5 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  Try again
                </button>
              </div>
            )}

            {loadState === 'error' && (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <p className="text-sm text-[#93A9A2]">Something went wrong loading your assessment.</p>
                <button
                  type="button"
                  onClick={() => void loadNext()}
                  className="rounded-[10px] bg-[#064655] px-5 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  Try again
                </button>
              </div>
            )}

            {loadState === 'question' && question && (
              <div className="flex flex-col gap-5">
                <h1 className="flex w-[681px] max-w-full items-center font-outfit text-[20px] font-medium leading-tight tracking-normal text-[#DDDDDD]">
                  How would you rate yourself in {question.ladder.skillLabel}?
                </h1>

                <div
                  className="flex w-[681px] max-w-full flex-col gap-6"
                  role="radiogroup"
                  aria-label={`How would you rate yourself in ${question.ladder.skillLabel}?`}
                >
                  {options.map((option) => {
                    const selected = selectedLevel === option.level;
                    return (
                      <div
                        key={option.level}
                        className={`box-border w-[680px] max-w-full rounded-[20px] p-px ${
                          selected
                            ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]'
                            : 'bg-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setSelectedLevel(option.level)}
                          className="flex min-h-[65px] w-full items-center rounded-[19px] bg-[#1D232B] px-4 py-4 text-left transition-colors hover:bg-[#222830]"
                        >
                          <span className="flex min-w-0 items-center gap-4">
                            <span
                              className={`relative flex h-5 w-5 shrink-0 rounded-[10px] ${
                                selected
                                  ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] shadow-[0px_4px_20px_0px_rgba(0,0,0,0.06)]'
                                  : 'bg-[#FFFFFF1A]'
                              }`}
                              aria-hidden
                            >
                              {selected ? (
                                <span className="absolute left-[3px] top-[3px] h-3.5 w-3.5 rounded-[10px] bg-white" />
                              ) : null}
                            </span>
                            <span className="min-w-0 font-outfit text-[15px] font-medium leading-snug tracking-normal text-[#D7D7D7]">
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
            <div className="relative z-10 mt-auto flex h-[91px] w-full items-center justify-center rounded-b-[30px] border-0 bg-[#181D25] shadow-none">
              <button
                type="button"
                disabled={selectedLevel === null || submitting}
                onClick={() => void handleNext()}
                className="box-border inline-flex h-[50px] w-[246px] items-center justify-center gap-2.5 rounded-[10px] bg-[#064655] px-5 py-3 text-center font-outfit text-[16px] font-medium tracking-normal text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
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
