'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchSession, updateSessionSummary, type SessionDetail } from '@/lib/sessions';
import { fetchSessionFeedback, type FeedbackView } from '@/lib/feedback';
import { initialsFromName } from '@/lib/connect';
import { SessionFeedbackForm, GivenFeedbackView } from './SessionFeedbackForm';
import { ReportIssueModal } from './ReportIssueModal';

function formatScheduledAt(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', {
    day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

// No AI-generated summary pipeline exists (P3-AI-01.1) — this is the manual,
// Lifter-authored substitute the product chose instead, not a stopgap for it.
function SessionSummarySection({
  sessionId,
  role,
  summary,
  onSaved,
}: {
  sessionId: string;
  role: 'riser' | 'lifter';
  summary: string | null;
  onSaved: (summary: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(summary ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  if (role === 'riser') {
    return (
      <div className="mt-5 border-t border-dash-card-divider pt-5">
        <h3 className="font-outfit text-sm font-semibold text-white">Session Summary</h3>
        <p className="mt-2 whitespace-pre-wrap font-outfit text-sm text-dash-text-quiet">
          {summary?.trim() ? summary : 'Your Lifter hasn’t added a session summary yet.'}
        </p>
      </div>
    );
  }

  const handleSave = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setSaving(true);
    setSaveError(false);
    updateSessionSummary(sessionId, trimmed)
      .then((updated) => {
        onSaved(updated.lifter_summary ?? trimmed);
        setEditing(false);
      })
      .catch(() => setSaveError(true))
      .finally(() => setSaving(false));
  };

  return (
    <div className="mt-5 border-t border-dash-card-divider pt-5">
      <h3 className="font-outfit text-sm font-semibold text-white">Session Summary</h3>
      <p className="mt-1 font-outfit text-xs text-dash-text-quiet">
        Add a short recap of what you covered — your Riser will see this on their Session Completed screen.
      </p>
      {editing || !summary ? (
        <div className="mt-3 flex flex-col gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            maxLength={4000}
            placeholder="e.g. We reviewed your career trajectory and identified two priority skill gaps..."
            className="w-full rounded-[10px] border border-dash-card-divider bg-dash-input-bg p-3 font-outfit text-sm text-white outline-none placeholder:text-dash-text-quiet"
          />
          {saveError ? (
            <p className="font-outfit text-xs text-red-400">Couldn&apos;t save your summary. Please try again.</p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !draft.trim()}
              className="flex h-9 items-center justify-center rounded-[10px] bg-dash-match-badge-bg px-4 font-outfit text-sm text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Summary'}
            </button>
            {summary ? (
              <button
                type="button"
                onClick={() => { setDraft(summary); setEditing(false); }}
                className="flex h-9 items-center justify-center rounded-[10px] px-4 font-outfit text-sm text-dash-text-quiet transition-opacity hover:opacity-80"
              >
                Cancel
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <p className="whitespace-pre-wrap font-outfit text-sm text-dash-text-quiet">{summary}</p>
          <button
            type="button"
            onClick={() => { setDraft(summary); setEditing(true); }}
            className="self-start font-outfit text-xs text-accent-cyan transition-opacity hover:opacity-80"
          >
            Edit
          </button>
        </div>
      )}
    </div>
  );
}

export function SessionCompletedHero({
  sessionId,
  role,
  homeHref,
}: {
  sessionId: string;
  role: 'riser' | 'lifter';
  homeHref: string;
}) {
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [given, setGiven] = useState<FeedbackView | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const [sessionRes, feedbackRes] = await Promise.all([
          fetchSession(sessionId, ac.signal),
          fetchSessionFeedback(sessionId, ac.signal).catch(() => ({ session_id: sessionId, given: null, received: null })),
        ]);
        if (ac.signal.aborted) return;
        setSession(sessionRes);
        setGiven(feedbackRes.given);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [sessionId]);

  if (loading) {
    return <p className="px-6 py-16 text-center font-outfit text-sm text-dash-text-quiet">Loading…</p>;
  }
  if (error || !session) {
    return <p className="px-6 py-16 text-center font-outfit text-sm text-dash-text-quiet">Could not load this session.</p>;
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-16 pt-8 sm:px-6 lg:px-10">
      <div className="mb-8 flex items-start gap-4">
        <div className="flex h-[63px] w-[63px] shrink-0 items-center justify-center rounded-full bg-dash-success-green/15">
          <svg viewBox="0 0 24 24" className="h-8 w-8 text-dash-success-green" fill="none" aria-hidden>
            <path d="M4.5 12.5 9.5 17.5 19.5 6.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div>
          <h1 className="font-outfit text-[28px] font-semibold text-dash-success-green sm:text-[30px]">Session Completed!</h1>
          <p className="mt-1 font-outfit text-[16px] text-dash-success-green/80 sm:text-[18px]">
            Great work today! You are one step closer to your goals.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <section className="flex-1 rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8">
          <div className="flex items-start gap-4">
            <div
              className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-2xl font-bold uppercase text-text-primary"
              aria-hidden
            >
              {initialsFromName(session.other_party.name)}
            </div>
            <div className="flex min-w-0 flex-col justify-between gap-2">
              <div>
                <h2 className="font-outfit text-lg font-semibold text-white">Session with {session.other_party.name}</h2>
                <p className="mt-0.5 font-outfit text-sm text-dash-text-quiet">{session.other_party.title || session.topic}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-outfit text-sm text-dash-text-quiet">
                <span className="flex items-center gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                  Video Meet
                </span>
                {session.scheduled_at && (
                  <span className="flex items-center gap-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/solar-calendar-linear-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                    {formatScheduledAt(session.scheduled_at)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <SessionSummarySection
            sessionId={sessionId}
            role={role}
            summary={session.lifter_summary}
            onSaved={(updatedSummary) =>
              setSession((prev) => (prev ? { ...prev, lifter_summary: updatedSummary } : prev))
            }
          />
        </section>

        <section className="flex-1 rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8">
          {given === undefined ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          ) : given ? (
            <div className="flex flex-col gap-5">
              <h2 className="font-outfit text-xl font-semibold text-white">Your review</h2>
              <GivenFeedbackView feedback={given} />
            </div>
          ) : (
            <SessionFeedbackForm
              sessionId={sessionId}
              role={role}
              otherPartyName={session.other_party.name}
              onSubmitted={setGiven}
            />
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href={homeHref}
              className="brand-gradient-bg flex h-12 flex-1 items-center justify-center rounded-[10px] p-px transition-opacity hover:opacity-90"
            >
              <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-dash-view-profile-bg font-outfit text-sm text-dash-view-profile-text">
                Go to Dashboard
              </span>
            </Link>
          </div>

          {role === 'riser' && (
            <>
              <div className="mt-6 h-px w-full bg-dash-card-divider" aria-hidden />
              <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-[20px] bg-dash-input-bg p-5 sm:flex-row sm:items-center">
                <p className="max-w-[280px] font-outfit text-sm text-dash-text-quiet">
                  Had issues with the session? Please let us know so we can help
                </p>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex h-10 shrink-0 items-center justify-center rounded-[10px] bg-dash-match-badge-bg px-5 font-outfit text-sm text-white transition-opacity hover:opacity-90"
                >
                  Report an Issue
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {role === 'riser' && (
        <ReportIssueModal open={reportOpen} onClose={() => setReportOpen(false)} sessionId={sessionId} />
      )}
    </div>
  );
}
