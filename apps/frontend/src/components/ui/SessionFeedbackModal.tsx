'use client';

import { useEffect, useState } from 'react';
import { fetchSessionFeedback, type FeedbackView } from '@/lib/feedback';
import { SessionFeedbackForm, GivenFeedbackView } from './SessionFeedbackForm';

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function ModalOverlay({
  onClose,
  labelledBy,
  children,
}: {
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
}) {
  // Backdrop click closes, and so does Escape — the "already reviewed" state
  // below has no submit/cancel button of its own to fall back on, so without
  // this a viewer with nothing to click can only escape via a hard reload.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={onClose}
    >
      {children}
    </div>
  );
}

/** "Add Review" entry point from the sessions list — opens the same submit flow
 * used right after a call ends, for a session the user didn't rate then. */
export function SessionFeedbackModal({
  open,
  onClose,
  sessionId,
  role,
  otherPartyName,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  role: 'riser' | 'lifter';
  otherPartyName: string;
  onSubmitted: (view: FeedbackView) => void;
}) {
  const [existing, setExisting] = useState<FeedbackView | null | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    void (async () => {
      try {
        const pair = await fetchSessionFeedback(sessionId, ac.signal);
        if (!ac.signal.aborted) setExisting(pair.given);
      } catch {
        if (!ac.signal.aborted) setExisting(null);
      }
    })();
    return () => ac.abort();
  }, [open, sessionId]);

  if (!open) return null;

  return (
    <ModalOverlay onClose={onClose} labelledBy="session-feedback-modal-title">
      <div
        className="relative w-full max-w-[520px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="session-feedback-modal-title" className="sr-only">
          Session feedback
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-dash-text-role transition-colors hover:bg-white/5 hover:text-auth-text"
        >
          <CloseIcon />
        </button>
        {existing === undefined ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : existing ? (
          <GivenFeedbackView feedback={existing} />
        ) : (
          <SessionFeedbackForm
            sessionId={sessionId}
            role={role}
            otherPartyName={otherPartyName}
            onSubmitted={(view) => {
              setExisting(view);
              onSubmitted(view);
            }}
          />
        )}
      </div>
    </ModalOverlay>
  );
}
