'use client';

import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useEffect, useState } from 'react';
import { useAuth, useClerk, useUser } from '@/lib/clerk-react';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import { RoleAwareLink } from '@/components/ui/RoleAwareLink';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import { VerifyPhoneModal } from '@/components/settings/VerifyPhoneModal';
import {
  experienceLabel,
  prettifySkillKey,
  userTypeLabel,
  fetchUserProfile,
  resetMyAccount,
  deleteMyAccount,
  type UserProfile,
} from '@/lib/user-profile';
import { fetchRoadmap, type RoadmapData } from '@/lib/roadmap';
import { fetchSessions } from '@/lib/sessions';
import { formatInrLakhs } from '@/lib/dashboard';
import { initialsFromName } from '@/lib/connect';
import { config } from '@/config';

function Tag({ label, size = 'md' }: { label: string; size?: 'md' | 'sm' }) {
  const sizeClass = size === 'md' ? 'h-[30px] px-4 text-sm' : 'h-[25px] px-3 text-xs';
  return (
    <span
      className={`inline-flex items-center justify-center whitespace-nowrap rounded-md bg-dash-insight-tag-bg font-outfit ${sizeClass}`}
    >
      <span className="brand-gradient-text">{label}</span>
    </span>
  );
}

function MetricCard({
  value,
  title,
  subtitle,
  icon,
}: {
  value: string;
  title: string;
  subtitle: string;
  icon: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-[21px] border border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_11px_0px_rgba(0,0,0,0.08)]">
      <div className="mb-4 flex h-[51px] w-[51px] items-center justify-center rounded-full bg-dash-tag-purple-bg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt="" className="h-[23px] w-[23px] object-contain" aria-hidden />
      </div>
      <p className="font-outfit text-[16px] font-medium text-brand-green">{value}</p>
      <p className="mt-2 font-outfit text-sm text-auth-text">
        {title} <span className="text-dash-text-faint">{subtitle}</span>
      </p>
    </div>
  );
}

// "Mid-Level (3-5 years)" → { stage: "Mid-Level", duration: "3-5 years" }
function splitExperienceLabel(label: string): { stage: string; duration: string } {
  const match = label.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (!match) return { stage: label, duration: '' };
  return { stage: match[1] ?? label, duration: match[2] ?? '' };
}

const DELETE_ACCOUNT_ERROR_MESSAGES: Record<string, string> = {
  delete_account_disabled: 'Account deletion is temporarily unavailable. Please contact support.',
  already_deleted: 'This account has already been deleted.',
};

export default function SettingsProfilePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const { user } = useUser();
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [roadmap, setRoadmap] = useState<RoadmapData | null>(null);
  const [sessionCount, setSessionCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleReset() {
    setResetting(true);
    setResetError(null);
    try {
      await resetMyAccount();
      // Hard navigation so Clerk re-fetches the session token with onboardingComplete cleared.
      window.location.replace('/onboarding');
    } catch {
      setResetError('Reset failed. Please try again.');
      setResetting(false);
      setConfirmReset(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      await signOut({ redirectUrl: '/' });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setDeleteError(DELETE_ACCOUNT_ERROR_MESSAGES[code] ?? 'Delete failed. Please try again.');
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const p = await fetchUserProfile(ac.signal);
        if (ac.signal.aborted) return;
        setProfile(p);

        // Both riser-only/optional — a lifter, or a riser with no trajectory yet,
        // simply sees '—' for the metric cards below instead of failing the page.
        await fetchRoadmap(ac.signal)
          .then((r) => !ac.signal.aborted && setRoadmap(r))
          .catch(() => {});
        await fetchSessions({ status: ['COMPLETED'] }, ac.signal)
          .then((r) => !ac.signal.aborted && setSessionCount(r.total))
          .catch(() => {});
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const careerTags = [profile?.industry, profile?.function].filter((tag): tag is string => Boolean(tag));
  const { stage: careerStage, duration: experienceDuration } = splitExperienceLabel(
    experienceLabel(profile?.yearsExperience ?? null),
  );

  const careerStats = [
    { icon: '/images/profile-career-stage-icon.png', value: careerStage, label: 'Career Stage' },
    { icon: '/images/profile-experience-icon.png', value: experienceDuration || '—', label: 'Experience' },
    {
      icon: '/images/profile-mentor-sessions-icon.png',
      value: sessionCount === null ? '—' : String(sessionCount),
      label: 'Mentor Sessions',
    },
  ] as const;

  const metrics = [
    {
      value: roadmap ? formatInrLakhs(roadmap.summary.totalValueUnlockedInr) : '—',
      title: 'Career Value',
      subtitle: 'unlocked via milestones',
      // No career-value/ROI-specific icon exists in public/images yet — keep the padlock
      // here only until a real asset is added.
      icon: '/images/profile-metric-padlock-icon.png',
    },
    {
      value: roadmap ? `${roadmap.summary.progressPct}%` : '—',
      title: 'Trajectory',
      subtitle: 'Overall Completion',
      icon: '/images/metric-progress-icon.png',
    },
    {
      value: roadmap ? String(roadmap.summary.milestonesComplete) : '—',
      title: 'Milestones',
      subtitle: 'achieved so far',
      icon: '/images/metric-milestone-icon.png',
    },
  ] as const;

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
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          {!isLoaded || loading ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          ) : !isSignedIn ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Sign in to view your profile.</p>
          ) : error || !profile ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your profile.</p>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              {/* Profile header */}
              <section className="dash-hero-gradient-bg relative overflow-hidden rounded-[24px] p-5 sm:p-6 lg:rounded-[40px] lg:p-8">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                  {profile.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.photoUrl}
                      alt={profile.name}
                      className="h-40 w-40 shrink-0 self-center rounded-[32px] object-cover sm:h-[220px] sm:w-[220px] sm:self-start lg:h-[270px] lg:w-[270px] lg:rounded-[40px]"
                    />
                  ) : (
                    <div className="flex h-40 w-40 shrink-0 items-center justify-center self-center rounded-[32px] bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-4xl font-bold uppercase text-text-primary sm:h-[220px] sm:w-[220px] sm:self-start lg:h-[270px] lg:w-[270px] lg:rounded-[40px]">
                      {initialsFromName(profile.name)}
                    </div>
                  )}

                  <div className="relative w-full flex-1 overflow-hidden rounded-[24px] bg-black/10 p-5 sm:p-6 lg:rounded-[40px] lg:p-8">
                    <RoleAwareLink
                      href="/settings/profile/edit"
                      className="absolute right-5 top-5 z-10 flex items-center gap-2 rounded-[10px] bg-auth-btn px-4 py-2 font-outfit text-sm text-white sm:right-6 sm:top-6 lg:right-8 lg:top-8"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/images/edit-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                      Edit
                    </RoleAwareLink>

                    <div className="flex max-w-[calc(100%-96px)] flex-wrap items-center gap-3">
                      <h2 className="font-outfit text-xl font-medium text-white lg:text-[30px]">{profile.name}</h2>
                      <span className="rounded-[7px] bg-dash-tag-purple-bg px-3 py-1 font-outfit text-sm text-dash-tag-purple-text">
                        {userTypeLabel(profile.userType)}
                      </span>
                    </div>

                    {(profile.currentRole || profile.currentCompany) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <p className="font-outfit text-sm text-dash-text-role">
                          {profile.currentRole}
                          {profile.currentRole && profile.currentCompany ? ',' : ''}
                        </p>
                        {profile.currentCompany && (
                          <p className="font-outfit text-sm text-dash-text-role">{profile.currentCompany}</p>
                        )}
                      </div>
                    )}

                    {careerTags.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {careerTags.map((tag) => (
                          <Tag key={tag} label={tag} />
                        ))}
                      </div>
                    )}

                    <div className="my-5 h-px w-full bg-dash-card-divider" />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      {careerStats.map(({ icon, value, label }) => (
                        <div key={label} className="flex items-center gap-3">
                          <div className="flex h-[33px] w-[33px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={icon} alt="" className="h-4 w-4 object-contain" aria-hidden />
                          </div>
                          <div>
                            <p className="font-outfit text-sm font-medium text-auth-text">{value}</p>
                            <p className="font-outfit text-xs font-light text-dash-text-description">{label}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Phone number — read from Clerk client-side directly (verified phone /
                  pending_phone), not the backend profile fetch above; see
                  PendingPhoneReminder for the same source of truth. */}
              <section className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8 lg:rounded-[30px]">
                {(() => {
                  const verifiedPhone = user?.phoneNumbers.find((p) => p.verification?.status === 'verified');
                  const pendingPhone = user?.unsafeMetadata?.['pending_phone'];
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Phone number</h3>
                        <p className="mt-2 font-outfit text-sm text-dash-text-body-muted">
                          {verifiedPhone
                            ? verifiedPhone.phoneNumber
                            : typeof pendingPhone === 'string' && pendingPhone
                              ? `${pendingPhone} — not verified yet`
                              : 'Not added yet.'}
                        </p>
                      </div>
                      {!verifiedPhone && (
                        <button
                          type="button"
                          onClick={() => setPhoneModalOpen(true)}
                          className="rounded-[10px] bg-auth-btn px-4 py-2 font-outfit text-sm text-white transition-opacity hover:opacity-90"
                        >
                          {typeof pendingPhone === 'string' && pendingPhone ? 'Verify phone' : 'Add phone'}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </section>

              {/* About / Career Goal / Skills / Languages */}
              <section className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8 lg:rounded-[30px]">
                <div className="flex flex-col gap-8">
                  <div>
                    <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">About Me</h3>
                    <p className="mt-3 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                      {profile.bio || 'No bio added yet.'}
                    </p>
                  </div>

                  {(profile.userType === 'riser' || profile.userType === 'both') && (
                    <div>
                      <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Career Goal</h3>
                      <p className="mt-3 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                        {profile.careerAmbition || 'No career goal added yet.'}
                      </p>
                    </div>
                  )}

                  <div>
                    <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Skills</h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {profile.skills.length > 0 ? (
                        profile.skills.map((skill) => <Tag key={skill} label={prettifySkillKey(skill)} size="sm" />)
                      ) : (
                        <p className="font-outfit text-sm text-dash-text-body-muted">No skills added yet.</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Languages I speak</h3>
                    <p className="mt-3 font-outfit text-sm text-dash-text-body-muted">
                      {profile.languages?.length > 0 ? profile.languages.join(', ') : 'Not added yet.'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Professional details — Lifter/both only, mirrors the edit page's gated section */}
              {(profile.userType === 'lifter' || profile.userType === 'both') && (
                <section className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8 lg:rounded-[30px]">
                  <div className="flex flex-col gap-8">
                    <div>
                      <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                        Biggest Achievement
                      </h3>
                      <p className="mt-3 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                        {profile.keyAchievements || 'No achievement added yet.'}
                      </p>
                    </div>

                    <div>
                      <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                        Certifications
                      </h3>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {profile.certifications.length > 0 ? (
                          profile.certifications.map((cert) => (
                            <Tag key={cert.name} label={cert.name} size="sm" />
                          ))
                        ) : (
                          <p className="font-outfit text-sm text-dash-text-body-muted">
                            No certifications added yet.
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                        Top 5 areas of expertise
                      </h3>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {profile.expertiseAreas.length > 0 ? (
                          profile.expertiseAreas.map((area) => (
                            <Tag key={area} label={prettifySkillKey(area)} size="sm" />
                          ))
                        ) : (
                          <p className="font-outfit text-sm text-dash-text-body-muted">
                            No expertise areas added yet.
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                        Years of Mentoring Experience
                      </h3>
                      <p className="mt-3 font-outfit text-sm text-dash-text-body-muted">
                        {profile.mentoringYearsExperience ? `${profile.mentoringYearsExperience} years` : 'Not added yet.'}
                      </p>
                    </div>

                    <div>
                      <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">
                        Who do you help?
                      </h3>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(profile.whoDoYouHelp ?? []).length > 0 ? (
                          (profile.whoDoYouHelp ?? []).map((option) => (
                            <Tag key={option} label={option} size="sm" />
                          ))
                        ) : (
                          <p className="font-outfit text-sm text-dash-text-body-muted">Not added yet.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Metrics — Riser trajectory concepts (Career Value/Trajectory/Milestones), not applicable to a Lifter */}
              {(profile.userType === 'riser' || profile.userType === 'both') && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {metrics.map((metric) => (
                    <MetricCard key={metric.title} {...metric} />
                  ))}
                </div>
              )}

              {(profile.isResetEnabled || profile.isDeleteEnabled) && (
              <section className="rounded-[24px] border border-accent-red/30 bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8 lg:rounded-[30px]">
                <div className="mb-1 flex items-center gap-2">
                  <h3 className="font-outfit text-lg font-semibold text-accent-red lg:text-2xl">Danger zone</h3>
                  {config.NODE_ENV !== 'production' && (
                    <span className="rounded bg-yellow-500/20 px-1.5 py-0.5 font-outfit text-[10px] font-bold uppercase tracking-wide text-yellow-400">
                      Dev only
                    </span>
                  )}
                </div>

                {profile.isResetEnabled && (
                  <>
                    <p className="mt-3 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                      Resets all your career data — trajectories, profile, preferences, and consents. Your
                      login and email are preserved. This cannot be undone.
                    </p>

                    {resetError && (
                      <p className="mt-3 font-outfit text-sm text-accent-red" role="alert">
                        {resetError}
                      </p>
                    )}

                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="mt-4 rounded-[10px] border border-accent-red/50 px-4 py-2 font-outfit text-sm font-medium text-accent-red transition-colors hover:bg-accent-red/10"
                      >
                        Reset account
                      </button>
                    ) : (
                      <div className="mt-4 space-y-3">
                        <p className="font-outfit text-sm font-medium text-accent-red">
                          Are you sure? All career data will be permanently deleted.
                        </p>
                        <div className="flex gap-3">
                          <button
                            type="button"
                            disabled={resetting}
                            onClick={() => void handleReset()}
                            className="rounded-[10px] bg-accent-red px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {resetting ? 'Resetting…' : 'Yes, reset my account'}
                          </button>
                          <button
                            type="button"
                            disabled={resetting}
                            onClick={() => setConfirmReset(false)}
                            className="rounded-[10px] border border-dash-panel-border px-4 py-2 font-outfit text-sm text-dash-text-body-muted transition-colors hover:text-auth-text disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {profile.isDeleteEnabled && (
                  <div className="mt-6 border-t border-accent-red/20 pt-6">
                    <h4 className="font-outfit text-sm font-semibold text-accent-red lg:text-base">
                      Delete account
                    </h4>
                    <p className="mt-2 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                      Permanently ends your LYFTRR account. You&apos;ll be signed out immediately and
                      won&apos;t be able to sign back in. This cannot be undone.
                    </p>

                    {deleteError && (
                      <p className="mt-3 font-outfit text-sm text-accent-red" role="alert">
                        {deleteError}
                      </p>
                    )}

                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="mt-4 rounded-[10px] border border-accent-red/50 px-4 py-2 font-outfit text-sm font-medium text-accent-red transition-colors hover:bg-accent-red/10"
                      >
                        Delete account
                      </button>
                    ) : (
                      <div className="mt-4 space-y-3">
                        <p className="font-outfit text-sm font-medium text-accent-red">
                          Are you sure? Your account will be permanently deleted and you&apos;ll be
                          signed out.
                        </p>
                        <div className="flex gap-3">
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => void handleDelete()}
                            className="rounded-[10px] bg-accent-red px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {deleting ? 'Deleting…' : 'Yes, delete my account'}
                          </button>
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => setConfirmDelete(false)}
                            className="rounded-[10px] border border-dash-panel-border px-4 py-2 font-outfit text-sm text-dash-text-body-muted transition-colors hover:text-auth-text disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
              )}
            </div>
          )}
        </div>
      </main>

      <VerifyPhoneModal
        open={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        initialPhone={typeof user?.unsafeMetadata?.['pending_phone'] === 'string' ? (user.unsafeMetadata['pending_phone'] as string) : undefined}
        onVerified={() => void user?.reload()}
      />
    </div>
  );
}
