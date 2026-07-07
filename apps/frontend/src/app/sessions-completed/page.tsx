'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const AI_SUMMARY_POINTS = [
  'Discussed your current role & long term career goals.',
  'Explored transition path into Data PM.',
  'Identified key skills to focus on (SQL, Data Modeling, Stakeholder Management).',
  'Arun shared recommended resources and learning roadmap .',
  'Action plan created with next steps & milestones.',
] as const;

const SESSION_COMPLETED_HERO_BG_CLASS =
  'pointer-events-none absolute left-1/2 top-[73px] z-0 box-border h-[296px] w-full max-w-[1440px] -translate-x-1/2 bg-[#061517] opacity-100';

const SESSION_COMPLETED_CHECK_ICON_CLASS =
  'absolute left-[41px] top-[173px] z-10 box-border h-[63px] w-[63px] object-contain opacity-100';

const SESSION_COMPLETED_TITLE_CLASS =
  'absolute left-[124px] top-[176px] z-10 box-border flex h-[28px] w-[291px] items-center opacity-100 align-middle font-outfit text-[30px] font-semibold leading-[60px] tracking-[0] text-[#5C8F57]';

const SESSION_COMPLETED_SUBTITLE_CLASS =
  'absolute left-[124px] top-[216px] z-10 box-border flex h-[20px] w-[624px] items-center opacity-100 align-middle font-outfit text-[18px] font-normal leading-[20px] tracking-[0] text-[#5C8F57]';

const SESSION_SUMMARY_CARD_CLASS =
  'absolute left-[55px] top-[310px] z-10 box-border h-[519px] w-[728px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SESSION_MENTOR_AVATAR_CLASS =
  'absolute left-[41px] top-[37px] box-border h-[96px] w-[96px] shrink-0 rounded-full object-cover opacity-100';

const SESSION_INFO_BLOCK_CLASS =
  'absolute left-[162px] top-[35px] box-border flex h-[99px] w-[447.9205322265625px] flex-col justify-between opacity-100';

const SESSION_SUMMARY_DIVIDER_CLASS =
  'absolute left-[44px] top-[173px] box-border h-px w-[685px] bg-[#3A3A3D] opacity-100';

const SESSION_AI_SPARKLE_ICON_CLASS =
  'absolute left-[41px] top-[203px] box-border h-[21px] w-[21px] object-contain opacity-100';

const SESSION_AI_SUMMARY_TITLE_CLASS =
  'absolute left-[72px] top-[203px] box-border flex h-[20px] items-center opacity-100 align-middle font-outfit text-[20px] font-semibold leading-[20px] tracking-[0] text-[#8774DC]';

const SESSION_AI_SUMMARY_SUBTITLE_CLASS =
  'absolute left-[42px] top-[236px] box-border flex h-[19px] w-max max-w-none items-center whitespace-nowrap opacity-100 align-middle font-outfit text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5]';

const SESSION_AI_SUMMARY_LIST_CLASS =
  'absolute left-[42px] top-[289px] box-border flex h-[168px] w-[653px] flex-col gap-3 opacity-100';

const SESSION_AI_SUMMARY_CHECK_ICON_CLASS =
  'box-border h-[15.999999046325684px] w-[15.999999046325684px] shrink-0 opacity-100';

const SESSION_RATING_CARD_CLASS =
  'absolute left-[848px] top-[310px] z-10 box-border h-[622px] w-[591px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SESSION_FEEDBACK_LABEL_CLASS =
  'mt-6 block font-outfit text-sm text-[#D6D6D6]';

const SESSION_FEEDBACK_TEXTAREA_CLASS =
  'mt-2 w-full resize-none rounded-2xl border border-transparent bg-[#354749] px-4 py-3 font-outfit text-sm text-[#93A9A2] outline-none placeholder:text-[#93A9A2]/60 focus:border-dash-panel-border';

const SESSION_RATING_DIVIDER_CLASS =
  'mt-6 box-border h-px w-[591px] max-w-none -ml-6 bg-[#3A3A3D] opacity-100 sm:-ml-8';

const SESSION_DISPUTE_BOX_CLASS =
  'mt-10 box-border flex h-[100px] w-[521px] max-w-full items-center justify-between gap-4 rounded-[20px] bg-[#181D25] px-5 opacity-100';

const DISPUTE_MODAL_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-50 box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const DISPUTE_MODAL_PANEL_CLASS =
  'absolute left-[425px] top-[212px] box-border h-[622px] w-[591px] overflow-y-auto rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const DISPUTE_MODAL_TITLE_CLASS =
  'absolute left-[35.41px] top-[33px] box-border flex h-[34px] w-[442.8763732910156px] items-center opacity-100 align-middle font-outfit text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD]';

const DISPUTE_MODAL_SUBTITLE_CLASS =
  'absolute left-[34.4px] top-[69px] box-border flex h-[34px] w-[447.9205322265625px] items-center opacity-100 align-middle font-outfit text-[16px] font-normal leading-[20px] tracking-[0] text-[#8E8E8E]';

const DISPUTE_MODAL_ISSUE_TYPE_GROUP_CLASS = 'relative h-[71px] w-[521px]';

const DISPUTE_MODAL_ISSUE_TYPE_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] box-border flex h-[13px] w-[60px] items-center opacity-100 align-middle font-outfit text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6]';

const DISPUTE_MODAL_ISSUE_TYPE_SELECT_WRAPPER_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[521px] opacity-100 relative';

const DISPUTE_MODAL_ISSUE_TYPE_SELECT_CLASS =
  'box-border flex h-[50px] w-[521px] items-center appearance-none rounded-[12px] bg-[#354749] px-4 pr-10 font-outfit text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none focus:outline-none';

const DISPUTE_MODAL_ISSUE_TYPE_PLACEHOLDER_CLASS =
  'box-border h-[20px] w-[489px] font-outfit text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2]';

const DISPUTE_MODAL_DESCRIPTION_GROUP_CLASS = 'relative h-[130px] w-[521px]';

const DISPUTE_MODAL_DESCRIPTION_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] box-border flex h-[13px] w-[69px] items-center opacity-100 align-middle font-outfit text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6]';

const DISPUTE_MODAL_DESCRIPTION_TEXTAREA_CLASS =
  'absolute left-0 top-[21px] box-border h-[109px] w-[521px] resize-none rounded-[12px] bg-[#354749] px-4 py-3 font-outfit text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none placeholder:font-outfit placeholder:text-[16px] placeholder:font-normal placeholder:leading-[100%] placeholder:tracking-[0] placeholder:text-[#93A9A2] focus:outline-none';

const DISPUTE_MODAL_EVIDENCE_GROUP_CLASS = 'relative h-[130px] w-[521px]';

const DISPUTE_MODAL_EVIDENCE_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] box-border flex h-[13px] w-[113px] items-center opacity-100 align-middle font-outfit text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6]';

const DISPUTE_MODAL_EVIDENCE_UPLOAD_CLASS =
  'absolute left-0 top-[21px] box-border flex h-[109px] w-[521px] cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-[#354749] px-4 font-outfit text-sm text-[#93A9A2] opacity-100 transition-opacity hover:opacity-90';

const DISPUTE_MODAL_FIELD_CLASS =
  'w-full rounded-[12px] bg-[#354749] px-4 font-outfit text-base text-[#93A9A2] outline-none placeholder:text-[#93A9A2] focus:outline-none';

const DISPUTE_MODAL_CANCEL_BUTTON_CLASS =
  'absolute left-[35px] top-[523px] box-border flex h-[48px] w-[252.4349822998047px] items-center justify-center rounded-[10px] bg-[#56585A] font-outfit text-base text-white opacity-100 transition-opacity hover:opacity-90';

const DISPUTE_MODAL_SUBMIT_BUTTON_CLASS =
  'absolute left-[297.4349822998047px] top-[523px] box-border flex h-[48px] w-[258.56642150878906px] items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-base text-white opacity-100 transition-opacity hover:opacity-90';

const DISPUTE_SUCCESS_PANEL_CLASS =
  'absolute left-[501px] top-[408px] box-border h-[271px] w-[438px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const DISPUTE_SUCCESS_CONTENT_CLASS =
  'flex h-full flex-col items-center justify-center px-8 pt-20 text-center';

const DISPUTE_SUCCESS_TITLE_CLASS =
  'box-border flex h-[24px] w-[301px] items-center justify-center text-center font-outfit text-[18px] font-semibold leading-[24px] tracking-[0] text-[#DDDDDD] opacity-100';

const DISPUTE_SUCCESS_MESSAGE_CLASS =
  'mt-3 box-border flex h-[48px] w-[362px] items-center justify-center text-center font-outfit text-[14px] font-light leading-[24px] tracking-[0] text-[#8A8A8A] opacity-100';

const DISPUTE_ISSUE_TYPES = [
  'Mentor did not show up',
  'Technical issues during session',
  'Session quality concerns',
  'Payment or billing issue',
  'Other',
] as const;

const PAGE_CLASS = 'relative min-h-[max(100vh,1086px)] w-full bg-dash-header-bg';

function SummaryCheckIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={SESSION_AI_SUMMARY_CHECK_ICON_CLASS} aria-hidden>
      <defs>
        <linearGradient id="summary-check-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="1.1%" stopColor="#0B9BC1" />
          <stop offset="101.2%" stopColor="#16F3A2" />
        </linearGradient>
      </defs>
      <circle cx="8" cy="8" r="8" fill="url(#summary-check-gradient)" />
      <path
        d="M4.5 8L7 10.5L11.5 6"
        stroke="white"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RaiseDisputeModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [issueType, setIssueType] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<FileList | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    setShowSuccess(false);
    setIssueType('');
    setDescription('');
    setEvidenceFiles(null);
    onClose();
  };

  const handleSubmit = () => {
    setShowSuccess(true);
  };

  return (
    <div
      className={DISPUTE_MODAL_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby={showSuccess ? 'dispute-success-title' : 'raise-dispute-modal-title'}
      onClick={handleClose}
    >
      <div
        className={showSuccess ? DISPUTE_SUCCESS_PANEL_CLASS : DISPUTE_MODAL_PANEL_CLASS}
        onClick={(event) => event.stopPropagation()}
      >
        {showSuccess ? (
          <div className={DISPUTE_SUCCESS_CONTENT_CLASS}>
            <h2 id="dispute-success-title" className={DISPUTE_SUCCESS_TITLE_CLASS}>
              Dispute Raised
            </h2>
            <p className={DISPUTE_SUCCESS_MESSAGE_CLASS}>
              Your concern has been raised. You will be receiving an update on the same on your email in the next 48 hours
            </p>
          </div>
        ) : (
          <>
        <h2 id="raise-dispute-modal-title" className={DISPUTE_MODAL_TITLE_CLASS}>
          Raise Dispute
        </h2>
        <p className={DISPUTE_MODAL_SUBTITLE_CLASS}>
          Let us know what went wrong. We will look into it.
        </p>

        <div className="px-[34.4px] pt-[109px]">
        <div className="space-y-5">
          <div className={DISPUTE_MODAL_ISSUE_TYPE_GROUP_CLASS}>
            <label htmlFor="dispute-issue-type" className={DISPUTE_MODAL_ISSUE_TYPE_LABEL_CLASS}>
              Issue Type
            </label>
            <div className={DISPUTE_MODAL_ISSUE_TYPE_SELECT_WRAPPER_CLASS}>
              <select
                id="dispute-issue-type"
                value={issueType}
                onChange={(event) => setIssueType(event.target.value)}
                className={DISPUTE_MODAL_ISSUE_TYPE_SELECT_CLASS}
              >
                <option value="" disabled className={DISPUTE_MODAL_ISSUE_TYPE_PLACEHOLDER_CLASS}>
                  Select
                </option>
                {DISPUTE_ISSUE_TYPES.map((type) => (
                  <option key={type} value={type} className="bg-[#12171E] text-[#93A9A2]">
                    {type}
                  </option>
                ))}
              </select>
              <svg
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden
                className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#93A9A2]"
              >
                <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>

          <div className={DISPUTE_MODAL_DESCRIPTION_GROUP_CLASS}>
            <label htmlFor="dispute-description" className={DISPUTE_MODAL_DESCRIPTION_LABEL_CLASS}>
              Description
            </label>
            <textarea
              id="dispute-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Please describe the issue in detail"
              className={DISPUTE_MODAL_DESCRIPTION_TEXTAREA_CLASS}
            />
          </div>

          <div className={DISPUTE_MODAL_EVIDENCE_GROUP_CLASS}>
            <p className={DISPUTE_MODAL_EVIDENCE_LABEL_CLASS}>Evidence (optional)</p>
            <label htmlFor="dispute-evidence" className={DISPUTE_MODAL_EVIDENCE_UPLOAD_CLASS}>
              <svg viewBox="0 0 20 20" fill="none" aria-hidden className="h-5 w-5 shrink-0 text-[#93A9A2]">
                <path
                  d="M10 3.5V12.5M10 3.5L6.5 7M10 3.5L13.5 7M4.5 12.5V14.5C4.5 15.3284 5.17157 16 6 16H14C14.8284 16 15.5 15.3284 15.5 14.5V12.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>
                {evidenceFiles?.length
                  ? `${evidenceFiles.length} file${evidenceFiles.length === 1 ? '' : 's'} selected`
                  : 'Upload screenshots or document (JPG, PNG, PDF)'}
              </span>
            </label>
            <input
              id="dispute-evidence"
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              multiple
              className="sr-only"
              onChange={(event) => setEvidenceFiles(event.target.files)}
            />
          </div>
        </div>
        </div>

        <button type="button" onClick={handleClose} className={DISPUTE_MODAL_CANCEL_BUTTON_CLASS}>
          Cancel
        </button>
        <button type="button" onClick={handleSubmit} className={DISPUTE_MODAL_SUBMIT_BUTTON_CLASS}>
          Submit Dispute
        </button>
          </>
        )}
      </div>
    </div>
  );
}

function StarRating({ value, onChange }: { value: number; onChange: (rating: number) => void }) {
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
            onClick={() => onChange(star)}
            className="transition-opacity hover:opacity-80"
          >
            <svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden>
              <path
                d="M12 2l2.9 6.9 7.4.6-5.6 4.9 1.7 7.2L12 18.8 5.6 22.6l1.7-7.2L1.7 9.5l7.4-.6L12 2z"
                className={filled ? 'fill-[#F5C542]' : 'fill-none'}
                stroke={filled ? '#F5C542' : '#6B7280'}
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

export default function SessionsCompletedPage() {
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);

  return (
    <div className={PAGE_CLASS}>
      <DashboardTopBar />
      <div className={SESSION_COMPLETED_HERO_BG_CLASS} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/session-completed-check-icon.png" alt="" className={SESSION_COMPLETED_CHECK_ICON_CLASS} aria-hidden />
      <h1 className={SESSION_COMPLETED_TITLE_CLASS}>Session Completed!</h1>
      <p className={SESSION_COMPLETED_SUBTITLE_CLASS}>
        Great work today! You are one step closer to your goals.
      </p>

      <section className={SESSION_SUMMARY_CARD_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/arun-kumar-avatar.png"
          alt=""
          className={SESSION_MENTOR_AVATAR_CLASS}
          aria-hidden
        />

        <div className={SESSION_INFO_BLOCK_CLASS}>
          <div>
            <h2 className="font-outfit text-lg font-semibold text-white">Session with Arun Kumar</h2>
            <p className="mt-0.5 font-outfit text-sm text-dash-text-quiet">1:1 Career Strategy</p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-outfit text-sm text-dash-text-quiet">
            <span className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
              60 mins
            </span>
            <span className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
              Video Meet
            </span>
            <span className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/solar-calendar-linear-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
              30 April 2026, 2:00 PM · 60 min
            </span>
          </div>
        </div>

        <div className={SESSION_SUMMARY_DIVIDER_CLASS} aria-hidden />

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/ai-session-sparkle-icon.png" alt="" className={SESSION_AI_SPARKLE_ICON_CLASS} aria-hidden />

        <h3 className={SESSION_AI_SUMMARY_TITLE_CLASS}>AI Session Summary</h3>
        <p className={SESSION_AI_SUMMARY_SUBTITLE_CLASS}>
          Here&apos;s a quick recap of what was covered in your session
        </p>

        <ul className={SESSION_AI_SUMMARY_LIST_CLASS}>
          {AI_SUMMARY_POINTS.map((point) => (
            <li key={point} className="flex items-start gap-3">
              <SummaryCheckIcon />
              <span className="font-outfit text-sm leading-relaxed text-dash-text-body">{point}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${SESSION_RATING_CARD_CLASS} p-6 sm:p-8`}>
            <h2 className="font-outfit text-xl font-semibold text-white">Rate your session</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
              How would you rate your session with Arun Kumar
            </p>

            <div className="mt-5">
              <StarRating value={rating} onChange={setRating} />
            </div>

            <label className={SESSION_FEEDBACK_LABEL_CLASS} htmlFor="session-feedback">
              Share your feedback (optional)
            </label>
            <textarea
              id="session-feedback"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What did you like the most? Any suggestions?"
              rows={5}
              className={SESSION_FEEDBACK_TEXTAREA_CLASS}
            />

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/dashboardsubscriptionuser"
                className="brand-gradient-bg flex h-12 flex-1 items-center justify-center rounded-[10px] p-px transition-opacity hover:opacity-90"
              >
                <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-dash-view-profile-bg font-outfit text-sm text-dash-view-profile-text">
                  Go to Dashboard
                </span>
              </Link>
              <button
                type="button"
                className="flex h-12 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
              >
                Submit Review
              </button>
            </div>

            <div className={SESSION_RATING_DIVIDER_CLASS} aria-hidden />

            <div className={SESSION_DISPUTE_BOX_CLASS}>
              <p className="max-w-[280px] font-outfit text-sm text-dash-text-quiet">
                Had issues with the session? Please let us know so we can help
              </p>
              <button
                type="button"
                onClick={() => setDisputeModalOpen(true)}
                className="flex h-10 shrink-0 items-center justify-center rounded-[10px] bg-dash-match-badge-bg px-5 font-outfit text-sm text-white transition-opacity hover:opacity-90"
              >
                Raise Dispute
              </button>
            </div>
      </section>

      <RaiseDisputeModal open={disputeModalOpen} onClose={() => setDisputeModalOpen(false)} />
    </div>
  );
}
