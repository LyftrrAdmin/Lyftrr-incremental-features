'use client';

import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ServiceOfferingInput } from '@lyftrr/types';
import {
  SESSION_VALUE_MIN_INR,
  SESSION_VALUE_MAX_INR,
  SERVICE_OFFERING_DURATION_OPTIONS_MINUTES,
  SERVICE_OFFERING_HELPING_TAGS_MAX,
  SERVICE_OFFERING_TITLE_MAX_LENGTH,
  SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH,
  LIFTER_AVAILABILITY_BLOCKS_MAX,
} from '@lyftrr/constants';
import { useAuth, useUser } from '@/lib/clerk-react';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SuccessDialog } from '@/components/ui/SuccessDialog';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import {
  fetchMyOfferings,
  createOffering,
  updateOffering,
  deleteOffering,
  OfferingError,
  type ServiceOffering,
  type AvailabilityBlock,
} from '@/lib/lifter-offerings';
import {
  fetchAvailability,
  saveAvailability,
  AvailabilityError,
  DAYS_OF_WEEK,
  type DayOfWeek,
  type AvailabilityWindow,
  type AvailabilityException,
} from '@/lib/lifter-availability';

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-1.5 block font-outfit text-sm font-medium text-dash-label-text';

const CATEGORY_LABELS: Record<ServiceOfferingInput['category'], string> = {
  resume_review: 'Resume Review',
  mock_interview: 'Mock Interview',
  career_guidance: 'Career Guidance',
  skill_coaching: 'Skill Coaching',
  networking: 'Networking',
  portfolio_review: 'Portfolio Review',
  salary_negotiation: 'Salary Negotiation',
  other: 'Other',
};

const FORMAT_LABELS: Record<ServiceOfferingInput['delivery_format'], string> = {
  video_call: 'Video Meet',
  async_feedback: 'Async Feedback',
  chat: 'Chat',
};

// Video is the only delivery format the backend actually implements — every
// accepted session gets a 100ms room regardless of delivery_format. Only offer
// the format that matches real behavior; FORMAT_LABELS above is kept intact so
// any pre-existing offering with an old async_feedback/chat value still renders
// a real label instead of "undefined".
const SESSION_FORMAT_OPTIONS: { value: ServiceOfferingInput['delivery_format']; label: string }[] = [
  { value: 'video_call', label: FORMAT_LABELS.video_call },
];

const DURATION_OPTIONS = SERVICE_OFFERING_DURATION_OPTIONS_MINUTES;

const DAY_LABELS: Record<DayOfWeek, string> = {
  monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu',
  friday: 'Fri', saturday: 'Sat', sunday: 'Sun',
};

function TrashIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0h10l-.8 12.1a2 2 0 0 1-2 1.9H9.8a2 2 0 0 1-2-1.9L7 7z" />
    </svg>
  );
}

function PencilIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.5a2 2 0 0 1 2.8 2.8l-9.9 9.9-4 1 1-4 9.9-9.9z" />
    </svg>
  );
}

function EyeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function CardAddIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 5.5h-9A2 2 0 0 0 4.5 7.5v9A2 2 0 0 0 6.5 18.5H13" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.5 13.5v6M14.5 16.5h6" />
    </svg>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <circle cx="12" cy="12" r="8.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5V12l3 2" />
    </svg>
  );
}

function VideoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <rect x="2.5" y="6" width="13" height="12" rx="2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 10.5l6-3.2v9.4l-6-3.2" />
    </svg>
  );
}

/** "12:00" -> "12 PM" style compact label for the read-only availability summary. */
function formatHourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour12} ${period}` : `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatDaysRange(days: string[]): string {
  const order = DAYS_OF_WEEK;
  const present = order.filter((d) => days.includes(d));
  if (present.length === 0) return '';
  if (present.length === 1) return DAY_LABELS[present[0]];
  const isConsecutive = present.every((d, i) => i === 0 || order.indexOf(d) === order.indexOf(present[i - 1]) + 1);
  return isConsecutive
    ? `${DAY_LABELS[present[0]]}-${DAY_LABELS[present[present.length - 1]]}`
    : present.map((d) => DAY_LABELS[d]).join(', ');
}

function summarizeAvailability(blocks: AvailabilityBlock[]): string {
  if (blocks.length === 0) return 'Not set';
  return blocks
    .map((b) => `${formatDaysRange(b.days_of_week)} | ${formatHourLabel(b.start_time)}-${formatHourLabel(b.end_time)}`)
    .join('; ');
}

interface AvailBlockDraft {
  days: Set<DayOfWeek>;
  start: string;
  end: string;
}

const MAX_AVAIL_BLOCKS = LIFTER_AVAILABILITY_BLOCKS_MAX;

function emptyAvailBlock(): AvailBlockDraft {
  return { days: new Set(), start: '09:00', end: '18:00' };
}

/** Inverse of flattening blocks into windows — groups windows that share an
 * exact start/end time back into one block, same grouping `GET /api/lifter/me`
 * already does server-side. Two windows with the same range but different
 * days are one block; a different range is always a separate block, even if
 * the days overlap (that's the whole point of multiple blocks). */
function groupWindowsIntoBlocks(windows: AvailabilityWindow[]): AvailBlockDraft[] {
  const byRange = new Map<string, Set<DayOfWeek>>();
  for (const w of windows) {
    const key = `${w.start_time}|${w.end_time}`;
    const days = byRange.get(key) ?? new Set<DayOfWeek>();
    days.add(w.day_of_week);
    byRange.set(key, days);
  }
  return [...byRange.entries()].map(([key, days]) => {
    const [start, end] = key.split('|');
    return { days, start, end };
  });
}

interface OfferingFormState {
  title: string;
  category: ServiceOfferingInput['category'];
  price_inr: string;
  duration_minutes: number;
  delivery_format: ServiceOfferingInput['delivery_format'];
  description: string;
  helping_with_tags: string[];
  tagInput: string;
}

const EMPTY_OFFERING_FORM: OfferingFormState = {
  title: '',
  category: 'resume_review',
  price_inr: '',
  duration_minutes: 30,
  delivery_format: 'video_call',
  description: '',
  helping_with_tags: [],
  tagInput: '',
};

type Toast = { title: string; message: string };

export default function SettingsMySessionsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const router = useRouter();

  const userType = user?.publicMetadata?.userType as 'riser' | 'lifter' | 'both' | undefined;
  const isRiserOnly = userType === 'riser';

  useEffect(() => {
    if (isLoaded && isSignedIn && isRiserOnly) {
      router.replace('/settings/profile');
    }
  }, [isLoaded, isSignedIn, isRiserOnly, router]);

  const [offerings, setOfferings] = useState<ServiceOffering[]>([]);
  const [availabilityBlocks, setAvailabilityBlocks] = useState<AvailabilityBlock[]>([]);
  const [offeringsLoading, setOfferingsLoading] = useState(true);
  const [offeringsError, setOfferingsError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingOffering, setEditingOffering] = useState<ServiceOffering | null>(null);
  const [form, setForm] = useState<OfferingFormState>(EMPTY_OFFERING_FORM);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  const [detailOffering, setDetailOffering] = useState<ServiceOffering | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ServiceOffering | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const loadOfferings = useCallback(async (signal?: AbortSignal) => {
    setOfferingsLoading(true);
    setOfferingsError(null);
    try {
      const { offerings: items, availabilityBlocks: blocks } = await fetchMyOfferings(signal);
      if (signal?.aborted) return;
      setOfferings(items);
      setAvailabilityBlocks(blocks);
    } catch {
      if (signal?.aborted) return;
      setOfferingsError('Could not load your sessions. Try refreshing.');
    } finally {
      if (!signal?.aborted) setOfferingsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || isRiserOnly) return;
    const ac = new AbortController();
    void loadOfferings(ac.signal);
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isRiserOnly, loadOfferings]);

  function openAddForm() {
    setEditingOffering(null);
    setForm(EMPTY_OFFERING_FORM);
    setFieldError(null);
    setSubmitError(null);
    setShowForm(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function openEditForm(offering: ServiceOffering) {
    setDetailOffering(null);
    setEditingOffering(offering);
    setForm({
      title: offering.title,
      category: offering.category,
      price_inr: String(offering.price_inr),
      duration_minutes: offering.duration_minutes,
      delivery_format: offering.delivery_format,
      description: offering.description,
      helping_with_tags: offering.helping_with_tags,
      tagInput: '',
    });
    setFieldError(null);
    setSubmitError(null);
    setShowForm(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function closeForm() {
    setShowForm(false);
    setEditingOffering(null);
    setForm(EMPTY_OFFERING_FORM);
    setFieldError(null);
    setSubmitError(null);
  }

  function addTag() {
    const tag = form.tagInput.trim();
    if (!tag || form.helping_with_tags.includes(tag) || form.helping_with_tags.length >= SERVICE_OFFERING_HELPING_TAGS_MAX) {
      setForm((f) => ({ ...f, tagInput: '' }));
      return;
    }
    setForm((f) => ({ ...f, helping_with_tags: [...f.helping_with_tags, tag], tagInput: '' }));
  }

  function removeTag(tag: string) {
    setForm((f) => ({ ...f, helping_with_tags: f.helping_with_tags.filter((t) => t !== tag) }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldError(null);
    setSubmitError(null);

    const title = form.title.trim();
    const description = form.description.trim();
    const price = Number(form.price_inr);

    if (!title) {
      setFieldError('Enter a session title.');
      return;
    }
    if (!description) {
      setFieldError('Enter a description.');
      return;
    }
    if (!Number.isInteger(price) || price < SESSION_VALUE_MIN_INR || price > SESSION_VALUE_MAX_INR) {
      setFieldError(`Price must be between ₹${SESSION_VALUE_MIN_INR} and ₹${SESSION_VALUE_MAX_INR.toLocaleString('en-IN')}.`);
      return;
    }

    const input: ServiceOfferingInput = {
      title,
      category: form.category,
      duration_minutes: form.duration_minutes,
      price_inr: price,
      description,
      delivery_format: form.delivery_format,
      helping_with_tags: form.helping_with_tags,
    };

    setSubmitting(true);
    try {
      if (editingOffering) {
        await updateOffering(editingOffering.id, input);
      } else {
        await createOffering(input);
      }
      await loadOfferings();
      closeForm();
      setToast(
        editingOffering
          ? { title: 'Session Updated', message: 'Your changes have been saved and re-enter review.' }
          : { title: 'Session Added', message: 'New session offering has been successfully added.' },
      );
    } catch (err) {
      setSubmitError(
        err instanceof OfferingError ? 'Could not save this session. Check the details and try again.' : 'Could not save this session. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOffering(deleteTarget.id);
      await loadOfferings();
      setDeleteTarget(null);
      setDetailOffering(null);
    } catch {
      setToast({ title: 'Could Not Delete', message: 'Please try again in a moment.' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  // ── Availability editor ──────────────────────────────────────────────────
  // A repeatable list of blocks (a set of days + one exact time range) — same
  // model onboarding's step-3 already uses. One shared time range for every
  // selected day can't express disjoint hours on the same day (e.g. 7-9 AM
  // AND 6-9 PM on Mon/Wed/Fri), which is exactly what multiple blocks are for.
  const [availLoading, setAvailLoading] = useState(true);
  const [availError, setAvailError] = useState<string | null>(null);
  const [availSaving, setAvailSaving] = useState(false);
  const [availBlocks, setAvailBlocks] = useState<AvailBlockDraft[]>([emptyAvailBlock()]);
  const [exceptions, setExceptions] = useState<AvailabilityException[]>([]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || isRiserOnly) return;
    const ac = new AbortController();
    (async () => {
      setAvailLoading(true);
      try {
        const { windows, exceptions: exc } = await fetchAvailability(ac.signal);
        if (ac.signal.aborted) return;
        setExceptions(exc);
        setAvailBlocks(windows.length > 0 ? groupWindowsIntoBlocks(windows) : [emptyAvailBlock()]);
      } catch {
        if (!ac.signal.aborted) setAvailError('Could not load your availability.');
      } finally {
        if (!ac.signal.aborted) setAvailLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isRiserOnly]);

  function toggleBlockDay(index: number, day: DayOfWeek) {
    setAvailBlocks((prev) =>
      prev.map((b, i) => {
        if (i !== index) return b;
        const days = new Set(b.days);
        if (days.has(day)) days.delete(day);
        else days.add(day);
        return { ...b, days };
      }),
    );
  }

  function updateBlockTime(index: number, field: 'start' | 'end', value: string) {
    setAvailBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, [field]: value } : b)));
  }

  function addAvailBlock() {
    setAvailBlocks((prev) => (prev.length >= MAX_AVAIL_BLOCKS ? prev : [...prev, emptyAvailBlock()]));
  }

  function removeAvailBlock(index: number) {
    setAvailBlocks((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveAvailability() {
    setAvailError(null);
    const activeBlocks = availBlocks.filter((b) => b.days.size > 0);
    if (activeBlocks.length === 0) {
      setAvailError('Select at least one day.');
      return;
    }
    if (activeBlocks.some((b) => b.start >= b.end)) {
      setAvailError('Start time must be before end time in every time block.');
      return;
    }

    setAvailSaving(true);
    try {
      const windows = activeBlocks.flatMap((b) =>
        [...b.days].map((day) => ({ day_of_week: day, start_time: b.start, end_time: b.end })),
      );
      await saveAvailability(windows, exceptions);
      await loadOfferings();
      setToast({ title: 'Changes Saved!', message: 'Session Availability has been updated' });
    } catch (err) {
      setAvailError(
        err instanceof AvailabilityError && err.conflicts?.length
          ? `This would leave ${err.conflicts.length} already-booked session${err.conflicts.length > 1 ? 's' : ''} without matching availability.`
          : 'Could not save your availability. Try again.',
      );
    } finally {
      setAvailSaving(false);
    }
  }

  if (!isLoaded || (isSignedIn && isRiserOnly)) {
    return (
      <div className="min-h-screen w-full bg-dash-header-bg">
        <AccountTopBar />
        <div className="flex h-[60vh] items-center justify-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      </div>
    );
  }

  const hasOfferings = offerings.length > 0;

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <AccountTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {offeringsLoading ? (
              <section className="dash-hero-gradient-bg rounded-[24px] p-8 lg:rounded-[40px]">
                <p className="font-urbanist text-sm text-dash-text-quiet">Loading…</p>
              </section>
            ) : offeringsError ? (
              <section className="dash-hero-gradient-bg rounded-[24px] p-8 lg:rounded-[40px]">
                <p className="font-urbanist text-sm text-dash-badge-red">{offeringsError}</p>
              </section>
            ) : !hasOfferings ? (
              <section
                aria-label="No sessions added yet"
                className="dash-hero-gradient-bg flex flex-col items-center rounded-[24px] px-6 py-14 text-center lg:rounded-[40px]"
              >
                <CardAddIcon className="h-14 w-14 text-dash-text-faint" />
                <h2 className="mt-5 font-outfit text-2xl font-semibold text-white">No Sessions Added Yet</h2>
                <p className="mt-2 max-w-md font-urbanist text-sm text-dash-text-faint">
                  Add a session offering so Risers know what you can help them with.
                </p>
                <button
                  type="button"
                  onClick={openAddForm}
                  className="mt-6 rounded-[10px] bg-dash-primary-btn-bg px-8 py-3 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Add New Session
                </button>
              </section>
            ) : (
              <section
                aria-label="My sessions"
                className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-outfit text-[20px] font-medium text-dash-label-text">My Sessions</h2>
                  <button
                    type="button"
                    onClick={showForm && !editingOffering ? closeForm : openAddForm}
                    className="shrink-0 rounded-[10px] bg-dash-primary-btn-bg px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {showForm && !editingOffering ? 'Close' : '+ Add New Session'}
                  </button>
                </div>

                <ul className="mt-5 flex flex-col gap-3">
                  {offerings.map((offering) => (
                    <li
                      key={offering.id}
                      className="flex flex-col gap-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-outfit text-[16px] font-semibold text-auth-text">{offering.title}</p>
                          <span className="shrink-0 rounded-full border border-dash-card-border px-2.5 py-0.5 text-[11px] font-medium text-dash-payment-tab-text">
                            {CATEGORY_LABELS[offering.category]}
                          </span>
                          {offering.approval_status !== 'approved' && (
                            <span className="shrink-0 rounded border border-dash-badge-gold/40 bg-dash-badge-gold/15 px-2 py-0.5 text-[11px] font-semibold text-dash-badge-gold">
                              {offering.approval_status === 'pending' ? 'Pending Review' : 'Rejected'}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-3 font-urbanist text-xs text-dash-text-faint">
                          <span className="font-outfit text-sm font-semibold text-auth-text">
                            ₹{offering.price_inr.toLocaleString('en-IN')}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <ClockIcon className="h-3.5 w-3.5" /> {offering.duration_minutes} mins
                          </span>
                        </div>
                        <p className="mt-0.5 font-outfit text-xs text-dash-payment-subtitle">
                          Availability: {summarizeAvailability(availabilityBlocks)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(offering)}
                          aria-label="Delete session"
                          className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-dash-badge-red/15 text-dash-badge-red transition-opacity hover:opacity-90"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(offering)}
                          aria-label="Edit session"
                          className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-dash-view-profile-bg text-dash-view-profile-text transition-opacity hover:opacity-90"
                        >
                          <PencilIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailOffering(offering)}
                          aria-label="View session details"
                          className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-dash-tag-teal-bg text-dash-tag-teal-text transition-opacity hover:opacity-90"
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {showForm && (
              <section
                ref={formRef}
                aria-label={editingOffering ? 'Edit session' : 'Add new session'}
                className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-5 sm:p-8 lg:rounded-[30px]"
              >
                <h3 className="font-outfit text-lg font-semibold text-auth-text">
                  {editingOffering ? 'Edit Session' : 'Add New Session'}
                </h3>

                <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="session-title" className={LABEL_CLASS}>
                      Session Title
                    </label>
                    <input
                      id="session-title"
                      type="text"
                      value={form.title}
                      onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="e.g. Resume Review, Mock Interview"
                      maxLength={SERVICE_OFFERING_TITLE_MAX_LENGTH}
                      disabled={submitting}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="session-category" className={LABEL_CLASS}>
                        Category
                      </label>
                      <select
                        id="session-category"
                        value={form.category}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, category: e.target.value as ServiceOfferingInput['category'] }))
                        }
                        disabled={submitting}
                        className={INPUT_CLASS}
                      >
                        {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="session-price" className={LABEL_CLASS}>
                        Price (INR)
                      </label>
                      <input
                        id="session-price"
                        type="number"
                        inputMode="numeric"
                        min={SESSION_VALUE_MIN_INR}
                        max={SESSION_VALUE_MAX_INR}
                        value={form.price_inr}
                        onChange={(e) => setForm((f) => ({ ...f, price_inr: e.target.value }))}
                        placeholder={`${SESSION_VALUE_MIN_INR} – ${SESSION_VALUE_MAX_INR.toLocaleString('en-IN')}`}
                        disabled={submitting}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="session-duration" className={LABEL_CLASS}>
                        Session Duration
                      </label>
                      <select
                        id="session-duration"
                        value={form.duration_minutes}
                        onChange={(e) => setForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}
                        disabled={submitting}
                        className={INPUT_CLASS}
                      >
                        {DURATION_OPTIONS.map((d) => (
                          <option key={d} value={d}>{d} min</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="session-format" className={LABEL_CLASS}>
                        Session Format
                      </label>
                      <select
                        id="session-format"
                        value={form.delivery_format}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, delivery_format: e.target.value as ServiceOfferingInput['delivery_format'] }))
                        }
                        disabled={submitting}
                        className={INPUT_CLASS}
                      >
                        {SESSION_FORMAT_OPTIONS.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="session-description" className={LABEL_CLASS}>
                      Description
                    </label>
                    <textarea
                      id="session-description"
                      rows={3}
                      maxLength={SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH}
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      placeholder="e.g. 1:1 session to help you grow as an engineering leader."
                      disabled={submitting}
                      className={`${INPUT_CLASS} resize-none`}
                    />
                  </div>

                  <div>
                    <label htmlFor="session-helping-with" className={LABEL_CLASS}>
                      What you will be helping with (optional)
                    </label>
                    <input
                      id="session-helping-with"
                      type="text"
                      value={form.tagInput}
                      onChange={(e) => setForm((f) => ({ ...f, tagInput: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          addTag();
                        }
                      }}
                      onBlur={addTag}
                      placeholder="Enter"
                      disabled={submitting || form.helping_with_tags.length >= SERVICE_OFFERING_HELPING_TAGS_MAX}
                      className={INPUT_CLASS}
                    />
                    {form.helping_with_tags.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {form.helping_with_tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1.5 rounded-full border border-dash-tag-teal-text/40 bg-dash-tag-teal-bg px-3 py-1 text-xs font-medium text-dash-tag-teal-text"
                          >
                            {tag}
                            <button
                              type="button"
                              onClick={() => removeTag(tag)}
                              aria-label={`Remove ${tag}`}
                              className="text-dash-tag-teal-text/80 hover:text-dash-tag-teal-text"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {fieldError && <p className="font-urbanist text-sm text-dash-badge-red">{fieldError}</p>}
                  {submitError && (
                    <div className="rounded-[10px] border border-dash-badge-red/30 bg-dash-badge-red/10 px-3.5 py-2.5">
                      <p className="font-outfit text-sm text-dash-badge-red">{submitError}</p>
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-[10px] bg-dash-primary-btn-bg px-8 py-3 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {submitting ? 'Saving…' : 'Submit'}
                    </button>
                    <button
                      type="button"
                      onClick={closeForm}
                      disabled={submitting}
                      className="font-outfit text-sm font-semibold text-dash-text-quiet transition-colors hover:text-auth-text disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section
              aria-label="Session availability"
              className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-5 sm:p-8 lg:rounded-[30px]"
            >
              <h3 className="font-outfit text-lg font-semibold text-auth-text">Session Availability</h3>
              <p className="mt-1 font-urbanist text-xs text-dash-text-faint">
                Applies to every session offering above — set the days and hours Risers can book you.
              </p>

              {availLoading ? (
                <p className="mt-4 font-urbanist text-sm text-dash-text-quiet">Loading…</p>
              ) : (
                <div className="mt-5 space-y-4">
                  {availBlocks.map((block, i) => (
                    <div
                      key={i}
                      className="flex flex-col gap-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-input-bg p-4"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-outfit text-xs font-bold uppercase tracking-wider text-brand-green">
                          Time Block {i + 1}
                        </p>
                        {availBlocks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeAvailBlock(i)}
                            className="font-outfit text-xs text-dash-text-quiet transition-colors hover:text-dash-badge-red"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {DAYS_OF_WEEK.map((day) => (
                          <button
                            key={day}
                            type="button"
                            onClick={() => toggleBlockDay(i, day)}
                            className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold transition-colors ${
                              block.days.has(day)
                                ? 'dash-payment-tab-active-border text-auth-text'
                                : 'border-[0.5px] border-dash-payment-tab-border bg-dash-payment-tab-bg text-dash-payment-tab-text'
                            }`}
                          >
                            {DAY_LABELS[day]}
                          </button>
                        ))}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 sm:max-w-md">
                        <div>
                          <label htmlFor={`avail-start-${i}`} className={LABEL_CLASS}>
                            Start Time
                          </label>
                          <input
                            id={`avail-start-${i}`}
                            type="time"
                            value={block.start}
                            onChange={(e) => updateBlockTime(i, 'start', e.target.value)}
                            disabled={availSaving}
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label htmlFor={`avail-end-${i}`} className={LABEL_CLASS}>
                            End Time
                          </label>
                          <input
                            id={`avail-end-${i}`}
                            type="time"
                            value={block.end}
                            onChange={(e) => updateBlockTime(i, 'end', e.target.value)}
                            disabled={availSaving}
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                      {block.days.size > 0 && block.start >= block.end && (
                        <p className="font-urbanist text-xs text-dash-badge-red">End time must be after start time.</p>
                      )}
                    </div>
                  ))}

                  {availBlocks.length < MAX_AVAIL_BLOCKS && (
                    <button
                      type="button"
                      onClick={addAvailBlock}
                      className="w-full rounded-[10px] border border-dashed border-dash-payment-tab-border py-2.5 font-outfit text-sm text-dash-text-quiet transition-colors hover:border-brand-green/40 hover:text-brand-green"
                    >
                      + Add another time block
                    </button>
                  )}
                  <p className="font-urbanist text-xs text-dash-text-faint">
                    Add a second time block for disjoint hours on the same day, e.g. mornings and evenings.
                  </p>

                  {availError && <p className="font-urbanist text-sm text-dash-badge-red">{availError}</p>}

                  <button
                    type="button"
                    onClick={() => void handleSaveAvailability()}
                    disabled={availSaving}
                    className="rounded-[10px] bg-dash-primary-btn-bg px-8 py-3 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {availSaving ? 'Saving…' : 'Save Availability'}
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {detailOffering && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-lg rounded-[20px] bg-dash-card-bg p-6 sm:p-8">
            <div className="flex items-center justify-between">
              <h3 className="font-outfit text-lg font-semibold text-white">Session Detail</h3>
              <button
                type="button"
                onClick={() => setDetailOffering(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-dash-view-profile-bg text-dash-text-quiet transition-opacity hover:opacity-90"
              >
                ×
              </button>
            </div>

            <div className="mt-5 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-outfit text-[18px] font-semibold text-auth-text">{detailOffering.title}</p>
                  <span className="mt-1.5 inline-block rounded-full border border-dash-card-border px-2.5 py-0.5 text-[11px] font-medium text-dash-payment-tab-text">
                    {CATEGORY_LABELS[detailOffering.category]}
                  </span>
                </div>
                <p className="shrink-0 font-outfit text-lg font-semibold text-auth-text">
                  ₹{detailOffering.price_inr.toLocaleString('en-IN')}
                </p>
              </div>

              <div className="mt-4 flex items-center gap-5 font-urbanist text-sm text-dash-text-faint">
                <span className="inline-flex items-center gap-1.5">
                  <ClockIcon className="h-4 w-4" /> {detailOffering.duration_minutes} mins
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <VideoIcon className="h-4 w-4" /> {FORMAT_LABELS[detailOffering.delivery_format]}
                </span>
              </div>

              <div className="mt-4">
                <p className="font-outfit text-sm font-semibold text-auth-text">Description</p>
                <p className="mt-1 font-urbanist text-sm text-dash-text-faint">{detailOffering.description}</p>
              </div>

              {detailOffering.helping_with_tags.length > 0 && (
                <div className="mt-4">
                  <p className="font-outfit text-sm font-semibold text-auth-text">Helping with</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {detailOffering.helping_with_tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-dash-tag-teal-text/40 bg-dash-tag-teal-bg px-3 py-1 text-xs font-medium text-dash-tag-teal-text"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(detailOffering)}
                aria-label="Delete session"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-dash-badge-red/15 text-dash-badge-red transition-opacity hover:opacity-90"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => openEditForm(detailOffering)}
                className="dash-edit-btn-gradient-border flex-1 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-auth-text"
              >
                Edit Session Details
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Session"
          message="Are you sure you want to delete this session?"
          confirmLabel="Yes, Delete"
          confirmingLabel="Deleting…"
          submitting={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete()}
        />
      )}

      {toast && (
        <SuccessDialog title={toast.title} message={toast.message} onDismiss={() => setToast(null)} />
      )}
    </div>
  );
}
