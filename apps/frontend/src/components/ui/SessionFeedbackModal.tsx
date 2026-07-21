'use client';

import { useEffect, useState } from 'react';
import { fetchSessionFeedback, type FeedbackView } from '@/lib/feedback';
import { SessionFeedbackForm, GivenFeedbackView } from './SessionFeedbackForm';

function ModalOverlay({
  onClose,
  labelledBy,
  children,
}: {
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
}) {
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
