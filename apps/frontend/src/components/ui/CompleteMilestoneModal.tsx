'use client';

import { useEffect, useState } from 'react';

const DEFAULT_SKILL_ROWS = [
  { id: 'system-design', label: 'System Design', initial: 2 },
  { id: 'technical-writing', label: 'Technical Writing', initial: 2 },
] as const;

function TrendIcon() {
  return (
    <svg
      width="24.19"
      height="17.58"
      viewBox="6.5 9 16 10"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <defs>
        <linearGradient id="what-happens-next-icon" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="1.1%" stopColor="#0B9BC1" />
          <stop offset="101.2%" stopColor="#16F3A2" />
        </linearGradient>
      </defs>
      <path
        d="M7 18l4.5-4.5 3 3L21 10"
        stroke="url(#what-happens-next-icon)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17 10h4v4"
        stroke="url(#what-happens-next-icon)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A milestone's own skill, keyed by its real catalog skill_key (from that
 * milestone's trajectory_activities) — not free-text stage-level names. */
export interface MilestoneSkillOption {
  skillKey: string;
  label: string;
}

export interface MilestoneCompletionInput {
  evidenceLink?: string;
  evidenceNote?: string;
  skillRatings?: { skillKey: string; skillName: string; rating: number }[];
}

export function CompleteMilestoneModal({
  open,
  onClose,
  onComplete,
  milestoneTitle = 'Author & Drive adoption of 2+ RFCs',
  skills = [],
  submitting = false,
  activitiesIncomplete = false,
}: {
  open: boolean;
  onClose: () => void;
  onComplete?: (input: MilestoneCompletionInput) => void | Promise<void>;
  milestoneTitle?: string;
  /** The specific milestone's own skills (real skill_key + display label); falls back to Figma defaults. */
  skills?: MilestoneSkillOption[];
  submitting?: boolean;
  /** Defensive mirror of the Review button's own activities-done gate — this
   * modal is only ever opened from that already-gated button today, but this
   * keeps the submit action honest if that ever changes. */
  activitiesIncomplete?: boolean;
}) {
  const skillRows =
    skills.length > 0
      ? skills.slice(0, 4).map((skill) => ({
          id: skill.skillKey,
          skillKey: skill.skillKey,
          label: skill.label,
          initial: 2,
        }))
      : DEFAULT_SKILL_ROWS.map((s) => ({ ...s, skillKey: s.id }));

  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [ratings, setRatings] = useState<Record<string, number>>(() =>
    Object.fromEntries(skillRows.map((s) => [s.id, s.initial])),
  );

  useEffect(() => {
    if (!open) return;
    setRatings(Object.fromEntries(skillRows.map((s) => [s.id, s.initial])));
    window.scrollTo(0, 0);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when modal opens
  }, [open]);

  if (!open) return null;

  function handleClose() {
    if (submitting) return;
    setLink('');
    setNote('');
    setRatings(Object.fromEntries(skillRows.map((s) => [s.id, s.initial])));
    onClose();
  }

  async function handleComplete() {
    if (submitting || activitiesIncomplete) return;
    await onComplete?.({
      evidenceLink: link.trim() || undefined,
      evidenceNote: note.trim() || undefined,
      skillRatings: skillRows.map((s) => ({
        skillKey: s.skillKey,
        skillName: s.label,
        rating: ratings[s.id] ?? s.initial,
      })),
    });
    setLink('');
    setNote('');
    setRatings(Object.fromEntries(skillRows.map((s) => [s.id, s.initial])));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-x-hidden overflow-y-auto bg-black/50 p-4 backdrop-blur-[2px] sm:pt-[99px] sm:pb-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-milestone-modal-title"
      onClick={handleClose}
    >
      <div
        className="relative box-border flex h-[803px] w-full max-w-[782px] flex-col overflow-hidden rounded-[30px] bg-dash-panel-bg shadow-[0px_0px_15px_0px_var(--color-dash-shadow-soft)]"
        style={{ maxHeight: 'min(803px, calc(100vh - 2rem))' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto rounded-t-[30px] border-x-[0.5px] border-t-[0.5px] border-b-0 border-solid border-dash-panel-border px-[44px] pb-7 pt-8">
          <div className="flex h-7 w-fit max-w-full items-center gap-0">
            <h2
              id="complete-milestone-modal-title"
              className="flex h-7 w-[247px] max-w-full shrink-0 items-center font-outfit text-[24px] font-semibold leading-7 tracking-normal text-dash-text-heading"
            >
              Complete Milestone
            </h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/complete-milestone-sparkle.png"
              alt=""
              className="-ml-6 h-[21px] w-[23px] shrink-0"
              aria-hidden
            />
          </div>

          <div className="mt-5 flex items-start gap-3">
            <span className="flex h-[39.5px] w-[39.5px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-alt-bg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/complete-milestone-target.png"
                alt=""
                className="h-6 w-6"
                aria-hidden
              />
            </span>
            <div className="min-w-0">
              <p className="flex min-h-5 max-w-full items-center font-outfit text-[16px] font-medium leading-none tracking-normal text-dash-text-heading">
                {milestoneTitle}
              </p>
              <p className="mt-1.5 flex h-[15px] max-w-full items-center font-outfit text-[12px] font-light leading-none tracking-normal text-dash-text-meta">
                Great Progress! Two quick things to keep your report accurate:
              </p>
            </div>
          </div>

          <div className="mt-6">
            <h3 className="flex h-[17px] w-[350px] max-w-full items-center font-outfit text-[18px] font-semibold leading-[13px] tracking-normal text-dash-label-text">
              Evidence (optional but recommended)
            </h3>

            <div className="mt-6 box-border flex h-[210px] w-full max-w-[695px] flex-col justify-between">
              <label className="block">
                <span className="flex h-[13px] w-[154px] max-w-full items-center font-outfit text-[13px] font-semibold leading-[13px] tracking-normal text-dash-label-text">
                  Link to&nbsp;&nbsp;RFC / Doc / Report
                </span>
                <input
                  type="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="Upload"
                  disabled={submitting}
                  className="mt-2 box-border h-[50px] w-full rounded-[12px] border-none bg-dash-select-bg px-4 font-outfit text-[16px] font-normal leading-none tracking-normal text-dash-text-heading outline-none placeholder:text-dash-select-placeholder focus:outline-none disabled:opacity-60"
                />
              </label>

              <label className="block">
                <span className="flex h-[13px] w-16 max-w-full items-center font-outfit text-[13px] font-semibold leading-[13px] tracking-normal text-dash-label-text">
                  Short Note
                </span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="What was the outcome?"
                  disabled={submitting}
                  className="mt-2 box-border h-[94px] w-full resize-none rounded-[12px] border-none bg-dash-select-bg px-4 py-3 font-outfit text-[16px] font-normal leading-none tracking-normal text-dash-text-heading outline-none placeholder:text-dash-select-placeholder focus:outline-none disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          <div
            className="ml-[-24px] mt-6 h-0 w-[calc(100%+48px)] border-t-[0.5px] border-solid border-dash-calendar-muted"
            aria-hidden
          />

          <div className="mt-6">
            <h3 className="flex h-[17px] w-[350px] max-w-full items-center font-outfit text-[18px] font-semibold leading-[13px] tracking-normal text-dash-label-text">
              Where are the skills now?
            </h3>

            <div className="mt-4 flex flex-col gap-6">
              {skillRows.map((skill) => (
                <div
                  key={skill.id}
                  className="box-border flex h-[28.93px] w-full items-center justify-between gap-3 rounded-[6.94px]"
                >
                  <p className="font-outfit text-[14px] font-normal leading-5 text-dash-text-heading">
                    {skill.label}
                  </p>
                  <div className="flex items-center gap-2" role="radiogroup" aria-label={skill.label}>
                    {[1, 2, 3, 4].map((level) => {
                      const selected = ratings[skill.id] === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={submitting}
                          onClick={() =>
                            setRatings((prev) => ({ ...prev, [skill.id]: level }))
                          }
                          className={`flex h-[28.93px] w-[40.5px] items-center justify-center rounded-[6.94px] transition-opacity hover:opacity-90 disabled:opacity-50 ${
                            selected ? 'brand-gradient-bg' : 'bg-dash-insight-tag-bg'
                          }`}
                        >
                          <span
                            className={`flex h-[24.3px] w-[36.13px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[23.14px] tracking-normal ${
                              selected ? 'text-white' : 'brand-gradient-text'
                            }`}
                          >
                            {level}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 box-border flex h-14 w-full max-w-[694px] items-center gap-3 rounded-[15px] bg-dash-commitment-tile-bg px-4">
            <TrendIcon />
            <div className="min-w-0">
              <p className="mt-1 flex h-6 w-full max-w-[506px] items-center font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-heading">
                What Happens Next
              </p>
              <p className="-mt-2 flex h-6 w-full max-w-[616px] items-center overflow-hidden whitespace-nowrap font-outfit text-[12px] font-light leading-5 tracking-normal text-dash-text-muted-alt">
                Your proficiency + timeline update instantly. If this changes your path, we will
                show you before applying.
              </p>
            </div>
          </div>

          {activitiesIncomplete && (
            <p role="alert" className="mt-4 font-outfit text-[13px] font-normal leading-5 text-red-400">
              Complete all tasks before you can review this milestone
            </p>
          )}
        </div>

        <div className="box-border flex h-[97px] w-full shrink-0 items-center justify-between gap-6 rounded-t-none rounded-b-[30px] border-0 bg-dash-footer-bg px-[44px] shadow-[0px_0px_15px_0px_var(--color-dash-shadow-soft)] outline-none ring-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="inline-flex h-[50px] w-[190px] shrink-0 items-center justify-center gap-[10px] overflow-hidden rounded-[10px] border border-solid border-transparent px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-dash-view-profile-text transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              background:
                'linear-gradient(#35393F, #35393F) padding-box, linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%) border-box',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleComplete()}
            disabled={submitting || activitiesIncomplete}
            className="inline-flex h-[50px] w-full max-w-[481px] items-center justify-center gap-2.5 overflow-hidden rounded-[10px] border-0 bg-dash-primary-btn-bg px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Saving…' : 'Mark Milestone as Complete'}
          </button>
        </div>
      </div>
    </div>
  );
}
