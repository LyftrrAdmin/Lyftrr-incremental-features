'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import {
  fetchLifterMe,
  type LifterMe,
  type OfferingApprovalStatus,
  type VerificationState,
} from '@/lib/lifter-me';

const STATUS_COPY: Record<VerificationState, { badge: string; heading: string; body: string }> = {
  pending: {
    badge: 'Pending',
    heading: "You're in the queue",
    body: 'Your application has been received and is waiting for a team member to start reviewing it.',
  },
  under_review: {
    badge: 'Under Review',
    heading: 'A team member is reviewing your profile',
    body: "We're actively verifying your background and experience. We'll notify you as soon as a decision is made.",
  },
  changes_requested: {
    badge: 'Needs Changes',
    heading: 'A few changes are needed',
    body: 'Our team reviewed your application and asked for some changes before it can be approved. See the feedback below.',
  },
  approved: {
    badge: 'Approved',
    heading: "You're approved!",
    body: 'Your profile is now visible to Risers in Connect. Great work — sessions can start coming in.',
  },
  rejected: {
    badge: 'Not Approved',
    heading: 'Your application was not approved',
    body: "Your application didn't meet our verification requirements this time. See the feedback below.",
  },
};

const STATUS_BADGE_STYLE: Record<VerificationState, string> = {
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  under_review: 'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
  changes_requested: 'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
  approved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  rejected: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
};

const OFFERING_STATUS_STYLE: Record<OfferingApprovalStatus, string> = {
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  approved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  rejected: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
};

function formatEnumLabel(value: string): string {
  return value.replace(/_/g, ' ');
}

export default function DashboardLifterPage() {
  const [data, setData] = useState<LifterMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const me = await fetchLifterMe(ac.signal);
        if (ac.signal.aborted) return;
        setData(me);
      } catch (err) {
        if (ac.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 lg:px-8">
        {loading ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : error || !data ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
            <p className="font-outfit text-sm text-dash-text-quiet">{error ?? 'Could not load your dashboard.'}</p>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">
                Welcome back, {data.name.split(' ')[0]}
              </h1>
              {(data.current_role || data.current_company) && (
                <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[16px]">
                  {[data.current_role, data.current_company].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            {/* Application status */}
            <section className="mb-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-outfit text-lg font-semibold text-auth-text">
                  {STATUS_COPY[data.verification.status].heading}
                </h2>
                <span className={`shrink-0 rounded border px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${STATUS_BADGE_STYLE[data.verification.status]}`}>
                  {STATUS_COPY[data.verification.status].badge}
                </span>
              </div>
              <p className="mt-2 font-urbanist text-sm leading-relaxed text-dash-text-body">
                {STATUS_COPY[data.verification.status].body}
              </p>

              {data.verification.feedback && (
                <div className="mt-4 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5">
                  <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                    Feedback from our team
                  </p>
                  <p className="mt-1.5 font-urbanist text-sm leading-relaxed text-dash-text-body">
                    {data.verification.feedback}
                  </p>
                </div>
              )}

              {data.verification.status === 'changes_requested' && (
                <Link
                  href="/onboarding/lifter/step-1"
                  className="brand-gradient-bg mt-4 inline-flex items-center gap-2 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Update your application
                </Link>
              )}
            </section>

            {/* Session offerings */}
            {data.service_offerings.length > 0 && (
              <section>
                <h2 className="mb-3 font-outfit text-lg font-semibold text-auth-text">Your Session Offerings</h2>
                <div className="flex flex-col gap-3">
                  {data.service_offerings.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-5 py-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-outfit text-[16px] font-semibold text-auth-text">{o.title}</p>
                        <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${OFFERING_STATUS_STYLE[o.approval_status]}`}>
                          {o.approval_status}
                        </span>
                      </div>
                      <p className="mt-1 font-outfit text-xs text-dash-text-quiet">
                        ₹{o.price_inr} · {o.duration_minutes} min · {formatEnumLabel(o.category)} · {formatEnumLabel(o.delivery_format)}
                      </p>
                      {o.approval_status === 'pending' && (
                        <p className="mt-2 font-urbanist text-xs text-dash-text-faint">
                          Awaiting admin review — Risers won&apos;t see this offering until it&apos;s approved.
                        </p>
                      )}
                      {o.approval_status === 'rejected' && o.rejection_reason && (
                        <p className="mt-2 font-urbanist text-xs text-dash-badge-red">Reason: {o.rejection_reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
