'use client';

import { useState } from 'react';
import {
  submitRiserFeedback,
  submitLifterFeedback,
  OUTCOME_TAGS,
  RESULT_TAGS,
  type OutcomeTag,
  type ResultTag,
  type FeedbackView,
} from '@/lib/feedback';

const OUTCOME_TAG_LABEL: Record<OutcomeTag, string> = {
  helpful: 'Helpful',
  knowledgeable: 'Knowledgeable',
  well_prepared: 'Well prepared',
  clear_communication: 'Clear communication',
  actionable_advice: 'Actionable advice',
  great_listener: 'Great listener',
  on_time: 'On time',
  would_recommend: 'Would recommend',
};

const RESULT_TAG_LABEL: Record<ResultTag, string> = {
  got_job_offer: 'Got a job offer',
  gained_clarity: 'Gained clarity',
  got_unstuck: 'Got unstuck',
  built_confidence: 'Built confidence',
  improved_skills: 'Improved skills',
  expanded_network: 'Expanded network',
};

export function StarRating({ value, onChange }: { value: number; onChange?: (rating: number) => void }) {
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label="Session rating">
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={filled}
            aria-label={`${star} star${star === 1 ? '' : 's'}`}
            onClick={() => onChange?.(star)}
            disabled={!onChange}
            className="transition-opacity enabled:hover:opacity-80"
          >
            <svg viewBox="0 0 24 24" className={`h-8 w-8 ${filled ? 'text-dash-star-gold' : 'text-gray-500'}`} aria-hidden>
              <path
                d="M12 2l2.9 6.9 7.4.6-5.6 4.9 1.7 7.2L12 18.8 5.6 22.6l1.7-7.2L1.7 9.5l7.4-.6L12 2z"
                className={filled ? 'fill-current' : 'fill-none'}
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        );
      })}
    </div>
  );
}

function TagChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 rounded-md px-3 font-outfit text-xs transition-colors ${
        selected ? 'brand-gradient-bg text-white' : 'bg-dash-insight-tag-bg text-dash-text-quiet hover:opacity-90'
      }`}
    >
      {label}
    </button>
  );
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Read-only display of feedback already given for this side of a session. */
export function GivenFeedbackView({ feedback }: { feedback: FeedbackView }) {
  const tags = [...feedback.outcome_tags, ...feedback.result_tags];
  return (
    <div className="flex flex-col gap-3">
      <StarRating value={feedback.rating} />
      {feedback.comment && <p className="font-outfit text-sm text-dash-text-body">&ldquo;{feedback.comment}&rdquo;</p>}
      {feedback.mentee_prepared !== null && (
        <p className="font-outfit text-sm text-dash-text-quiet">
          Mentee prepared: {feedback.mentee_prepared ? 'Yes' : 'No'}
        </p>
      )}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {feedback.outcome_tags.map((tag) => (
            <span key={tag} className="rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs text-dash-text-quiet">
              {OUTCOME_TAG_LABEL[tag as OutcomeTag] ?? tag}
            </span>
          ))}
          {feedback.result_tags.map((tag) => (
            <span key={tag} className="rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs text-dash-text-quiet">
              {RESULT_TAG_LABEL[tag as ResultTag] ?? tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

interface SessionFeedbackFormProps {
  sessionId: string;
  role: 'riser' | 'lifter';
  otherPartyName: string;
  onSubmitted: (view: FeedbackView) => void;
}

export function SessionFeedbackForm({ sessionId, role, otherPartyName, onSubmitted }: SessionFeedbackFormProps) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [outcomeTags, setOutcomeTags] = useState<OutcomeTag[]>([]);
  const [resultTags, setResultTags] = useState<ResultTag[]>([]);
  const [menteePrepared, setMenteePrepared] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = rating > 0 && (role === 'riser' || menteePrepared !== null) && !submitting;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const view =
        role === 'riser'
          ? await submitRiserFeedback(sessionId, {
              rating,
              comment: comment.trim() || undefined,
              outcome_tags: outcomeTags,
              result_tags: resultTags,
            })
          : await submitLifterFeedback(sessionId, {
              rating,
              comment: comment.trim() || undefined,
              mentee_prepared: menteePrepared!,
            });
      onSubmitted(view);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'submit_failed';
      setError(
        message === 'submission_window_closed'
          ? 'The 72-hour window to leave feedback on this session has closed.'
          : message === 'already_gave_feedback'
            ? 'You already left feedback for this session.'
            : 'Could not submit your feedback — please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="font-outfit text-xl font-semibold text-white">Rate your session</h2>
        <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
          How would you rate your session with {otherPartyName}
        </p>
      </div>

      <StarRating value={rating} onChange={setRating} />

      {role === 'lifter' && (
        <div>
          <p className="mb-2 font-outfit text-sm font-medium text-dash-label-text">
            Was your mentee well-prepared? <span className="text-dash-badge-red">*</span>
          </p>
          <div className="flex gap-3">
            {[
              { label: 'Yes', value: true },
              { label: 'No', value: false },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setMenteePrepared(opt.value)}
                className={`h-9 rounded-[10px] px-5 font-outfit text-sm transition-colors ${
                  menteePrepared === opt.value
                    ? 'brand-gradient-bg text-white'
                    : 'bg-dash-insight-tag-bg text-dash-text-quiet hover:opacity-90'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {/* D192: without this, a Lifter who rates + comments but skips this
              toggle sees Submit Review stay disabled with no visible reason. */}
          {rating > 0 && menteePrepared === null && (
            <p className="mt-2 font-outfit text-xs" style={{ color: '#f59e0b' }}>
              Required to submit your review
            </p>
          )}
        </div>
      )}

      <div>
        <label htmlFor="session-feedback-comment" className="mb-2 block font-outfit text-sm font-medium text-dash-label-text">
          Share your feedback (optional)
        </label>
        <textarea
          id="session-feedback-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="What did you like the most? Any suggestions?"
          rows={4}
          className="w-full resize-none rounded-[12px] bg-auth-input px-4 py-3 font-outfit text-[15px] text-auth-placeholder outline-none placeholder:text-auth-placeholder"
        />
      </div>

      {role === 'riser' && (
        <>
          <div>
            <p className="mb-2 font-outfit text-sm font-medium text-dash-label-text">How did the Lifter come across?</p>
            <div className="flex flex-wrap gap-2">
              {OUTCOME_TAGS.map((tag) => (
                <TagChip
                  key={tag}
                  label={OUTCOME_TAG_LABEL[tag]}
                  selected={outcomeTags.includes(tag)}
                  onClick={() => setOutcomeTags((prev) => toggle(prev, tag))}
                />
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 font-outfit text-sm font-medium text-dash-label-text">What did this session help with?</p>
            <div className="flex flex-wrap gap-2">
              {RESULT_TAGS.map((tag) => (
                <TagChip
                  key={tag}
                  label={RESULT_TAG_LABEL[tag]}
                  selected={resultTags.includes(tag)}
                  onClick={() => setResultTags((prev) => toggle(prev, tag))}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {error && <p className="font-outfit text-sm text-dash-badge-red">{error}</p>}

      <button
        type="button"
        onClick={() => void handleSubmit()}
        disabled={!canSubmit}
        className="flex h-12 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? 'Submitting…' : 'Submit Review'}
      </button>
    </div>
  );
}
