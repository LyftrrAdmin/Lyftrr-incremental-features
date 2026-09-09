'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import {
  STATUS_LABEL,
  PAYMENT_STATUS_META,
  formatSessionDate,
} from '@/components/ui/MySessionsPage';
import {
  fetchSession,
  downloadSessionInvoice,
  type SessionDetail,
} from '@/lib/sessions';
import { fetchLifterProfile, initialsFromName, type LifterProfile } from '@/lib/connect';

const PAYOUT_STATUS_LABEL: Record<NonNullable<SessionDetail['lifter_payout_status']>, string> = {
  queued: 'Payout queued',
  processing: 'Payout processing',
  processed: 'Payout completed',
  failed: 'Payout failed',
  reversed: 'Payout reversed',
};

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-calendar-bg p-5">
      <p className="font-outfit text-sm font-medium text-auth-text">{title}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function SessionDetailContent() {
  const { isLoaded, isSignedIn } = useAuth();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session') ?? '';
  const role = searchParams.get('role') === 'lifter' ? 'lifter' : 'riser';
  const homeHref = role === 'lifter' ? '/dashboard-lifter' : RISER_HOME_URL;

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [lifterProfile, setLifterProfile] = useState<LifterProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [invoiceError, setInvoiceError] = useState(false);
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !sessionId) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const s = await fetchSession(sessionId, ac.signal);
        if (ac.signal.aborted) return;
        setSession(s);
        if (s.other_party.role === 'lifter') {
          fetchLifterProfile(s.other_party.user_id, ac.signal)
            .then((p) => {
              if (!ac.signal.aborted) setLifterProfile(p);
            })
            .catch(() => undefined);
        }
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, sessionId]);

  const handleDownloadInvoice = async () => {
    if (!session) return;
    setDownloadingInvoice(true);
    setInvoiceError(false);
    try {
      await downloadSessionInvoice(session.id);
    } catch {
      setInvoiceError(true);
    } finally {
      setDownloadingInvoice(false);
    }
  };

  if (!isLoaded || (isSignedIn && sessionId && loading)) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn || !sessionId || error || !session) {
    return (
      <div className="flex h-[60vh] items-center justify-center px-6">
        <p className="font-outfit text-sm text-dash-text-quiet">
          {!isSignedIn ? 'Sign in to view this session.' : !sessionId ? 'No session selected.' : 'Could not load this session.'}
        </p>
      </div>
    );
  }

  const other = session.other_party;
  const partyLabel = other.role === 'lifter' ? 'Mentor' : 'Riser';
  const canDownloadInvoice = session.payment_status !== null && session.payment_status !== 'created';

  return (
    <main className="mx-auto max-w-[900px] px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="font-outfit text-sm text-dash-text-faint">
        <Link href={homeHref} className="hover:opacity-80">Home</Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href={role === 'lifter' ? '/dashboard-lifter/session-completed' : '/sessions/completed'} className="hover:opacity-80">
          My Sessions
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <span>Session Detail</span>
      </nav>

      <div className="mt-4 flex flex-col gap-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white">{session.topic}</h1>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">{formatSessionDate(session.scheduled_at)}</p>
          </div>
          <span className="font-outfit text-sm text-dash-text-quiet">{STATUS_LABEL[session.status]}</span>
        </div>

        <InfoCard title={partyLabel}>
          <div className="flex items-center gap-3">
            {lifterProfile?.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lifterProfile.photo_url} alt={other.name} className="h-[53px] w-[53px] shrink-0 rounded-full object-cover" />
            ) : (
              <div className="flex h-[53px] w-[53px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-sm font-bold uppercase text-text-primary">
                {initialsFromName(other.name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-outfit text-sm font-medium capitalize text-auth-text">{other.name}</p>
              <p className="truncate font-outfit text-sm capitalize text-dash-text-role">{other.title}</p>
            </div>
            {lifterProfile?.match && (
              <span className="shrink-0 rounded-md bg-dash-match-badge-bg px-2.5 py-1 font-outfit text-xs text-white">
                {lifterProfile.match.score}% Match
              </span>
            )}
          </div>
        </InfoCard>

        {session.topic_notes && (
          <InfoCard title="Additional Comments">
            <p className="font-outfit text-sm text-dash-text-description">{session.topic_notes}</p>
          </InfoCard>
        )}

        {session.status === 'CANCELLED' && session.cancellation_reason && (
          <InfoCard title="Cancellation Reason">
            <p className="font-outfit text-sm text-dash-text-description">{session.cancellation_reason}</p>
          </InfoCard>
        )}

        {session.lifter_summary && (
          <InfoCard title="Session Summary">
            <p className="font-outfit text-sm text-dash-text-description">{session.lifter_summary}</p>
          </InfoCard>
        )}

        {session.payment_status && (
          <InfoCard title="Payment Status">
            <div className="flex flex-col gap-2">
              {PAYMENT_STATUS_META[session.payment_status] && (
                <p className={`font-outfit text-sm ${PAYMENT_STATUS_META[session.payment_status]!.className}`}>
                  {PAYMENT_STATUS_META[session.payment_status]!.label}
                </p>
              )}
              {session.escrow_release_at && (
                <p className="font-outfit text-xs text-dash-text-quiet">
                  Escrow release: {formatSessionDate(session.escrow_release_at)}
                </p>
              )}
              {session.lifter_payout_status && (
                <p className="font-outfit text-xs text-dash-text-quiet">
                  {PAYOUT_STATUS_LABEL[session.lifter_payout_status]}
                </p>
              )}
              {session.payment_updated_at && (
                <p className="font-outfit text-xs text-dash-text-quiet">
                  Last updated: {formatSessionDate(session.payment_updated_at)}
                </p>
              )}
            </div>
          </InfoCard>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          {canDownloadInvoice && (
            <button
              type="button"
              onClick={() => void handleDownloadInvoice()}
              disabled={downloadingInvoice}
              className="flex h-11 flex-1 items-center justify-center rounded-[10px] border border-dash-card-border bg-dash-insight-tag-bg font-outfit text-sm text-dash-view-profile-text transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {downloadingInvoice ? 'Downloading…' : 'Download Invoice'}
            </button>
          )}
        </div>
        {invoiceError && (
          <p className="font-outfit text-xs text-dash-badge-red" role="alert">
            Could not download the invoice — no payment record found for this session yet.
          </p>
        )}
      </div>
    </main>
  );
}

export default function SessionDetailPage() {
  return (
    <div className="min-h-screen bg-dash-header-bg">
      <Suspense
        fallback={
          <div className="flex h-[60vh] items-center justify-center">
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          </div>
        }
      >
        <SessionDetailWithTopBar />
      </Suspense>
    </div>
  );
}

function SessionDetailWithTopBar() {
  const searchParams = useSearchParams();
  const role = searchParams.get('role') === 'lifter' ? 'lifter' : 'riser';
  const TopBar = role === 'lifter' ? LifterTopBar : DashboardTopBar;
  return (
    <>
      <TopBar />
      <SessionDetailContent />
    </>
  );
}
