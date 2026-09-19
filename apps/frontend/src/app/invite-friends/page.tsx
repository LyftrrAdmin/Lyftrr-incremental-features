'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import QRCode from 'qrcode';
import { useAuth, useUser } from '@/lib/clerk-react';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import { RoleAwareLink } from '@/components/ui/RoleAwareLink';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import { fetchMyReferralStats, formatInr, formatRewardLabel, type ReferralStats } from '@/lib/referrals';
import { SuccessDialog } from '@/components/ui/SuccessDialog';
import { LIFTER_REFERRAL_CONVERSION_BONUS_INR, LIFTER_REFERRAL_SIGNUP_BONUS_INR } from '@lyftrr/constants';

const LIFTER_CASH_BONUSES = [
  { title: 'Friends Join', description: 'A referral counts once your friend signs up with your link.', amountInr: LIFTER_REFERRAL_SIGNUP_BONUS_INR },
  { title: 'Friends Subscribe', description: 'A bonus counts once your friend converts to a paid subscription.', amountInr: LIFTER_REFERRAL_CONVERSION_BONUS_INR },
] as const;

const SHARE_CHANNELS = ['whatsapp', 'instagram', 'linkedin', 'twitter'] as const;
type ShareChannel = (typeof SHARE_CHANNELS)[number];

type Toast = { title: string; message: string };

const SHARE_LABEL: Record<ShareChannel, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  twitter: 'Twitter/X',
};

function shareMessage(link: string): string {
  return `Join me on LYFTRR — ${link}`;
}

function shareUrl(channel: ShareChannel, link: string): string | null {
  const text = encodeURIComponent(shareMessage(link));
  const url = encodeURIComponent(link);
  switch (channel) {
    case 'whatsapp':
      return `https://wa.me/?text=${text}`;
    case 'twitter':
      return `https://twitter.com/intent/tweet?text=${text}`;
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${url}`;
    // Instagram has no web share-intent URL for regular posts/DMs — falls
    // back to copying the link instead (handled by the caller).
    case 'instagram':
      return null;
  }
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden>
      <rect x="7" y="7" width="9" height="9" rx="1.5" stroke="white" strokeWidth="1.4" />
      <path
        d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7"
        stroke="white"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function ShareIcon({ type }: { type: ShareChannel }) {
  if (type === 'whatsapp') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <path
          fill="#4CAF50"
          d="M12.04 2C6.58 2 2.15 6.4 2.15 11.82c0 1.96.52 3.8 1.44 5.4L2 22l4.95-1.52a9.9 9.9 0 0 0 5.09 1.4h.01c5.46 0 9.89-4.4 9.89-9.82S17.5 2 12.04 2Z"
        />
        <path
          fill="#FAFAFA"
          d="M17.8 15.98c-.24.67-1.4 1.23-1.93 1.31-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.6-2.9-1.25-4.79-4.17-4.93-4.36-.14-.2-1.16-1.54-1.16-2.94 0-1.4.73-2.09 1-2.37.26-.28.57-.35.76-.35h.55c.18 0 .41-.06.64.49.24.57.82 2 .89 2.14.07.14.12.3.02.49-.1.2-.15.32-.3.49-.14.17-.3.38-.43.51-.14.14-.29.29-.12.56.16.28.73 1.2 1.56 1.94 1.08.96 1.98 1.26 2.26 1.4.28.14.44.12.6-.07.17-.2.7-.81.89-1.09.18-.28.37-.23.62-.14.26.1 1.62.76 1.9.9.28.14.46.2.53.32.07.11.07.66-.17 1.33Z"
        />
      </svg>
    );
  }

  if (type === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden>
        <rect x="3" y="3" width="18" height="18" rx="5" stroke="#E1306C" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="4" stroke="#E1306C" strokeWidth="1.6" />
        <circle cx="17.5" cy="6.5" r="1" fill="#E1306C" />
      </svg>
    );
  }

  if (type === 'linkedin') {
    return (
      <svg viewBox="0 0 22 22" className="h-[22px] w-[22px]" aria-hidden>
        <rect width="22" height="22" rx="3" fill="#0077B5" />
        <path
          fill="#FFFFFF"
          d="M6.4 8.2H3.9V18h2.5V8.2ZM5.15 7.1a1.45 1.45 0 1 0 0-2.9 1.45 1.45 0 0 0 0 2.9ZM18.1 18h-2.5v-4.4c0-1.05-.02-2.4-1.46-2.4-1.46 0-1.69 1.14-1.69 2.32V18H10V8.2h2.4v1.23h.03c.33-.63 1.15-1.3 2.37-1.3 2.54 0 3.01 1.67 3.01 3.85V18Z"
        />
      </svg>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/share-twitter-x-icon.png" alt="" className="h-[22px] w-[22px] object-contain" aria-hidden />
  );
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // no-op if clipboard is unavailable
  }
}

export default function InviteFriendsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const isLifterOnly = user?.publicMetadata?.userType === 'lifter';
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!stats?.link) return;
    let cancelled = false;
    void QRCode.toDataURL(stats.link, {
      width: 284,
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [stats?.link]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const res = await fetchMyReferralStats(ac.signal);
        if (!ac.signal.aborted) setStats(res);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const handleCopy = async (type: 'code' | 'link', value: string, channel?: ShareChannel) => {
    await copyText(value);
    setCopied(type);
    window.setTimeout(() => setCopied(null), 1500);
    setToast(
      channel === 'instagram'
        ? { title: 'Link copied', message: 'Paste it into Instagram to share with your friends.' }
        : { title: 'Copied to clipboard', message: 'Your referral link is ready to share.' },
    );
  };

  function handleShare(channel: ShareChannel) {
    if (!stats) return;
    const url = shareUrl(channel, stats.link);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    // Instagram has no share-intent URL to prepopulate a post — open a new
    // tab synchronously (within this click, so popup blockers allow it)
    // and copy the link, so the user lands on Instagram ready to paste.
    if (channel === 'instagram') {
      window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    }
    void handleCopy('link', shareMessage(stats.link), channel);
  }

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <AccountTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <RoleAwareLink href="/refer-and-earn" className="transition-colors hover:text-white">
              Refer &amp; Earn
            </RoleAwareLink>
            <span className="mx-1">&gt;&gt;</span>
            <span>Invite Friends</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          {!isLoaded || loading ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          ) : !isSignedIn ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Sign in to invite friends.</p>
          ) : error || !stats ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your referral link.</p>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-8">
              {/* Invite panel */}
              <section
                aria-label="Invite friends"
                className="dash-hero-gradient-bg flex flex-col gap-7 rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]"
              >
                <div>
                  <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                    Invite Friends to LYFTRR
                  </h2>
                  <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                    Invite friends &amp; earn reward together
                  </p>
                </div>

                <div>
                  <p className="mb-2 font-outfit text-[16px] font-medium text-dash-label-text">Your Referral Code</p>
                  <div className="flex h-[58px] items-center justify-between gap-3 rounded-[11px] bg-auth-input px-4 shadow-[0px_4px_20px_0px_rgba(0,0,0,0.06)]">
                    <span className="brand-gradient-text truncate font-outfit text-[15px] font-extrabold uppercase tracking-[0.1em]">
                      {stats.code}
                    </span>
                    <button
                      type="button"
                      className="flex h-8 w-8 shrink-0 items-center justify-center transition-opacity hover:opacity-80"
                      aria-label={copied === 'code' ? 'Copied referral code' : 'Copy referral code'}
                      onClick={() => void handleCopy('code', stats.code)}
                    >
                      <CopyIcon />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className="h-px flex-1 bg-white/20" aria-hidden />
                  <span className="shrink-0 font-outfit text-sm font-medium text-dash-label-text/40">
                    or share your link
                  </span>
                  <span className="h-px flex-1 bg-white/20" aria-hidden />
                </div>

                <div className="flex h-[58px] items-center justify-between gap-3 rounded-[11px] bg-auth-input px-4 shadow-[0px_4px_20px_0px_rgba(0,0,0,0.06)]">
                  <span className="truncate font-outfit text-[16px] text-auth-text">{stats.link}</span>
                  <button
                    type="button"
                    className="flex h-8 w-8 shrink-0 items-center justify-center transition-opacity hover:opacity-80"
                    aria-label={copied === 'link' ? 'Copied referral link' : 'Copy referral link'}
                    onClick={() => void handleCopy('link', shareMessage(stats.link))}
                  >
                    <CopyIcon />
                  </button>
                </div>

                <div>
                  <p className="mb-3 font-outfit text-[16px] font-medium text-dash-label-text">Share Via</p>
                  <div className="flex flex-wrap gap-4">
                    {SHARE_CHANNELS.map((channel) => (
                      <button
                        key={channel}
                        type="button"
                        onClick={() => handleShare(channel)}
                        className="flex h-11 items-center justify-center gap-2.5 rounded-md bg-dash-insight-tag-bg px-5 transition-opacity hover:opacity-90"
                      >
                        <ShareIcon type={channel} />
                        <span className="whitespace-nowrap font-outfit text-xs text-dash-share-btn-text">
                          {SHARE_LABEL[channel]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* QR code — generated client-side from the real referral link. */}
              {qrDataUrl && (
                <section
                  aria-label="QR code"
                  className="flex flex-col items-center gap-6 rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:flex-row sm:p-8 lg:rounded-[30px]"
                >
                  <div className="h-[142px] w-[142px] shrink-0 overflow-hidden rounded-[10px] bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="Referral QR code"
                      className="h-full w-full rounded-[10px] object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <p className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                      Scan to join with your code
                    </p>
                    <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                      Great for Sharing in Person &amp; meetups
                    </p>
                  </div>
                  <a
                    href={qrDataUrl}
                    download="lyftrr-referral-qr.png"
                    className="dash-cancel-btn-gradient-border flex h-[44px] shrink-0 items-center justify-center gap-2 rounded-[10px] px-6 font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/download-qr-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
                    Download QR
                  </a>
                </section>
              )}

              {/* How you earn */}
              {isLifterOnly ? (
                <section
                  aria-label="How you earn"
                  className="flex flex-col items-center gap-8 rounded-[24px] bg-dash-card-bg p-6 sm:p-8 lg:rounded-[40px]"
                >
                  <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">How you Earn</h3>

                  <div className="flex flex-col items-center gap-8 sm:flex-row sm:flex-wrap sm:items-start sm:justify-center">
                    {LIFTER_CASH_BONUSES.map((bonus) => (
                      <div key={bonus.title} className="flex w-[280px] flex-col items-center text-center">
                        <p className="font-outfit text-lg font-medium text-auth-text">{bonus.title}</p>
                        <p className="mt-1 font-outfit text-[16px] font-light text-dash-text-description">
                          {bonus.description}
                        </p>
                        <span className="mt-3 inline-flex h-[29px] items-center justify-center rounded-md bg-dash-insight-tag-bg px-4">
                          <span className="brand-gradient-text font-outfit text-lg font-semibold">
                            {formatInr(bonus.amountInr)}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ) : (
                stats.tiers.length > 0 && (
                <section
                  aria-label="How you earn"
                  className="flex flex-col items-center gap-8 rounded-[24px] bg-dash-card-bg p-6 sm:p-8 lg:rounded-[40px]"
                >
                  <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">How you Earn</h3>

                  <div className="flex flex-col items-center gap-8 sm:flex-row sm:flex-wrap sm:items-start sm:justify-center">
                    {stats.tiers.map((tier) => (
                      <div key={tier.conversionsRequired} className="flex w-[280px] flex-col items-center text-center">
                        <p className="font-outfit text-lg font-medium text-auth-text">
                          {tier.conversionsRequired} successful {tier.conversionsRequired === 1 ? 'referral' : 'referrals'}
                        </p>
                        <p className="mt-1 font-outfit text-[16px] font-light text-dash-text-description">
                          A referral counts once your friend completes their first session.
                        </p>
                        <span className="mt-3 inline-flex h-[29px] items-center justify-center rounded-md bg-dash-insight-tag-bg px-4">
                          <span className="brand-gradient-text font-outfit text-lg font-semibold">
                            {formatRewardLabel(tier.rewardType, tier.rewardValue)}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
                )
              )}
            </div>
          )}
        </div>
      </main>

      {toast && (
        <SuccessDialog title={toast.title} message={toast.message} onDismiss={() => setToast(null)} />
      )}
    </div>
  );
}
