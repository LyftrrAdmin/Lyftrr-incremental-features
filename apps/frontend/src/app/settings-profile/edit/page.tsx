'use client';

import type { ComponentProps } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';

const FIELD_INPUT_CLASS =
  'h-[50px] w-full rounded-[12px] bg-auth-input px-4 py-[15px] font-outfit text-[16px] text-auth-placeholder outline-none focus:outline-none';

const FIELD_LABEL_CLASS = 'mb-[6px] block font-outfit text-[13px] font-semibold text-dash-label-text';

const FIELD_TEXTAREA_CLASS = `${FIELD_INPUT_CLASS} h-[137px] resize-none py-[15px]`;

const INITIAL_SKILLS = ['Product Strategy', 'User Research', 'Agile/Scrum', 'SQL (Learning)', 'Data Analysis'];

const INITIAL_LANGUAGES = ['English', 'Hindi', 'Telugu'];

function Field({ id, label, ...inputProps }: { id: string; label: string } & ComponentProps<'input'>) {
  return (
    <div>
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>
        {label}
      </label>
      <input id={id} className={FIELD_INPUT_CLASS} {...inputProps} />
    </div>
  );
}

function EditableTag({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs">
      <span className="brand-gradient-text">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="transition-opacity hover:opacity-70"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/profile-language-remove-icon.png"
          alt=""
          className="h-[13px] w-[13px] object-contain"
          aria-hidden
        />
      </button>
    </span>
  );
}

export default function SettingsProfileEditPage() {
  const router = useRouter();
  const [skills, setSkills] = useState<string[]>(INITIAL_SKILLS);
  const [languages, setLanguages] = useState<string[]>(INITIAL_LANGUAGES);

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
            {/* Personal information */}
            <section
              aria-label="Personal information"
              className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-6 lg:rounded-[40px] lg:p-8"
            >
              <div className="flex flex-col gap-6 sm:flex-row">
                <div className="relative shrink-0 self-center sm:self-start">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/myra-smith-avatar.png"
                    alt="Priya Kapoor"
                    className="h-[140px] w-[140px] rounded-full object-cover sm:h-[167px] sm:w-[167px]"
                  />
                  <button
                    type="button"
                    aria-label="Change profile photo"
                    className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-dash-panel-bg"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/profile-camera-icon.png"
                      alt=""
                      className="h-[15px] w-[15px] object-contain"
                      aria-hidden
                    />
                  </button>
                </div>

                <div className="flex flex-1 flex-col gap-5">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <Field id="first-name" label="First Name" defaultValue="Priya" />
                    <Field id="last-name" label="Last Name" defaultValue="Kapoor" />
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <Field id="designation" label="Designation" defaultValue="Lead Designer" />
                    <Field id="company" label="Company" defaultValue="Swiggy" />
                  </div>

                  <div>
                    <label htmlFor="about-me" className={FIELD_LABEL_CLASS}>
                      About Me
                    </label>
                    <textarea
                      id="about-me"
                      className={FIELD_TEXTAREA_CLASS}
                      defaultValue="3 year lead designer building food delivery experiences. Transitioning from feature execution to strategic product leadership. Passionate about data driven decisions and user obsession."
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div className="relative">
                      <label htmlFor="dob" className={FIELD_LABEL_CLASS}>
                        DOB
                      </label>
                      <input id="dob" className={`${FIELD_INPUT_CLASS} pr-10`} defaultValue="10/12/2000" />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/profile-dob-calendar-icon.png"
                        alt=""
                        className="pointer-events-none absolute bottom-[13px] right-4 h-[19px] w-[19px] object-contain"
                        aria-hidden
                      />
                    </div>
                    <div>
                      <label htmlFor="gender" className={FIELD_LABEL_CLASS}>
                        Gender
                      </label>
                      <div className="relative">
                        <select
                          id="gender"
                          defaultValue="Female"
                          className={`${FIELD_INPUT_CLASS} cursor-pointer appearance-none pr-10`}
                        >
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                        <svg
                          viewBox="0 0 16 16"
                          fill="none"
                          aria-hidden
                          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-auth-placeholder"
                        >
                          <path
                            d="M4 6l4 4 4-4"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="languages" className={FIELD_LABEL_CLASS}>
                      Languages I speak
                    </label>
                    <input id="languages" className={FIELD_INPUT_CLASS} placeholder="Add New" />
                    {languages.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {languages.map((language) => (
                          <EditableTag
                            key={language}
                            label={language}
                            onRemove={() => setLanguages((items) => items.filter((item) => item !== language))}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Professional information */}
            <section
              aria-label="Professional information"
              className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8 lg:rounded-[30px]"
            >
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <Field id="industry" label="Industry" defaultValue="Design" />
                <Field id="experience" label="Experience" defaultValue="3 Years" />
                <Field id="target-role" label="Target Role" defaultValue="Product Manager" />
              </div>

              <div className="mt-6">
                <label htmlFor="career-goal" className={FIELD_LABEL_CLASS}>
                  Career Goal
                </label>
                <textarea
                  id="career-goal"
                  rows={4}
                  className={FIELD_TEXTAREA_CLASS}
                  defaultValue="3 year lead designer building food delivery experiences. Transitioning from feature execution to strategic product leadership. Passionate about data driven decisions and user obsession."
                />
              </div>

              <div className="mt-6">
                <label htmlFor="skills" className={FIELD_LABEL_CLASS}>
                  Skills
                </label>
                <input id="skills" className={FIELD_INPUT_CLASS} placeholder="Add New" />
                {skills.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {skills.map((skill) => (
                      <EditableTag
                        key={skill}
                        label={skill}
                        onRemove={() => setSkills((items) => items.filter((item) => item !== skill))}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-8 flex justify-end">
                <button
                  type="button"
                  onClick={() => router.push('/settings-profile')}
                  className="flex h-[44px] items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-6 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
                >
                  Save Changes
                </button>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
