'use client';

import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';

const CAREER_TAGS = ['Technology', 'Product Strategy'] as const;

const SKILLS = ['Product Strategy', 'User Research', 'Agile/Scrum', 'SQL (Learning)', 'Data Analysis'] as const;

const LANGUAGES = ['English', 'Hindi', 'Telugu'] as const;

const CAREER_STATS = [
  { icon: '/images/profile-career-stage-icon.png', value: 'Mid Level', label: 'Career Stage' },
  { icon: '/images/profile-experience-icon.png', value: '3 Years', label: 'Experience' },
  { icon: '/images/profile-mentor-sessions-icon.png', value: '4', label: 'Mentor Sessions' },
] as const;

const METRICS = [
  { value: '1.2L', title: 'ROI (Public)', subtitle: 'tracked via career milestones' },
  { value: '42%', title: 'Trajectory', subtitle: 'Overall Completion' },
  { value: '12', title: 'Milestones', subtitle: 'achieved so far' },
] as const;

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

function MetricCard({ value, title, subtitle }: { value: string; title: string; subtitle: string }) {
  return (
    <div className="relative overflow-hidden rounded-[21px] border border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_11px_0px_rgba(0,0,0,0.08)]">
      <div className="mb-4 flex h-[51px] w-[51px] items-center justify-center rounded-full bg-dash-tag-purple-bg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/profile-metric-padlock-icon.png"
          alt=""
          className="h-[23px] w-[23px] object-contain"
          aria-hidden
        />
      </div>
      <p className="font-outfit text-[16px] font-medium text-brand-green">{value}</p>
      <p className="mt-2 font-outfit text-sm text-auth-text">
        {title} <span className="text-dash-text-faint">{subtitle}</span>
      </p>
    </div>
  );
}

export default function SettingsProfilePage() {
  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {/* Profile header */}
            <section className="dash-hero-gradient-bg relative overflow-hidden rounded-[24px] p-5 sm:p-6 lg:rounded-[40px] lg:p-8">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/myra-smith-avatar.png"
                  alt="Priya Kapoor"
                  className="h-40 w-40 shrink-0 self-center rounded-[32px] object-cover sm:h-[220px] sm:w-[220px] sm:self-start lg:h-[270px] lg:w-[270px] lg:rounded-[40px]"
                />

                <div className="relative w-full flex-1 overflow-hidden rounded-[24px] bg-black/10 p-5 sm:p-6 lg:rounded-[40px] lg:p-8">
                  <Link
                    href="/settings-profile/edit"
                    className="absolute right-5 top-5 z-10 flex items-center gap-2 rounded-[10px] bg-auth-btn px-4 py-2 font-outfit text-sm text-white sm:right-6 sm:top-6 lg:right-8 lg:top-8"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/edit-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                    Edit
                  </Link>

                  <div className="flex max-w-[calc(100%-96px)] flex-wrap items-center gap-3">
                    <h2 className="font-outfit text-xl font-medium text-white lg:text-[30px]">Priya Kapoor</h2>
                    <span className="rounded-[7px] bg-dash-tag-purple-bg px-3 py-1 font-outfit text-sm text-dash-tag-purple-text">
                      Level 2 Riser
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p className="font-outfit text-sm text-dash-text-role">Lead Designer,</p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/swiggy-logo.png" alt="Swiggy" className="h-[18px] w-auto object-contain" />
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {CAREER_TAGS.map((tag) => (
                      <Tag key={tag} label={tag} />
                    ))}
                  </div>

                  <div className="my-5 h-px w-full bg-dash-card-divider" />

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {CAREER_STATS.map(({ icon, value, label }) => (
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

            {/* About / Career Goal / Skills / Languages */}
            <section className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8 lg:rounded-[30px]">
              <div className="flex flex-col gap-8">
                <div>
                  <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">About Me</h3>
                  <p className="mt-3 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                    3 year lead designer building food delivery experiences. Transitioning from feature execution to
                    strategic product leadership. Passionate about data driven decisions and user obsession.
                  </p>
                </div>

                <div>
                  <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Career Goal</h3>
                  <p className="mt-3 font-outfit text-sm leading-relaxed text-dash-text-body-muted">
                    Become a senior PM at a top-tier tech company within 18 months, leading a team of 3+ PMs
                  </p>
                </div>

                <div>
                  <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Skills</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SKILLS.map((skill) => (
                      <Tag key={skill} label={skill} size="sm" />
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Languages I speak</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {LANGUAGES.map((language) => (
                      <Tag key={language} label={language} size="sm" />
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Metrics */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {METRICS.map((metric) => (
                <MetricCard key={metric.title} {...metric} />
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
