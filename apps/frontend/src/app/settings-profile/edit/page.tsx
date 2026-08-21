'use client';

import type { ComponentProps, KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { computeAge } from '@/lib/age';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import {
  fetchUserProfile,
  patchUserProfile,
  prettifySkillKey,
  uploadAvatar,
  LANGUAGE_OPTIONS,
  type ExperienceBand,
  type UserProfile,
} from '@/lib/user-profile';
import { initialsFromName } from '@/lib/connect';

type SkillSuggestion = { key: string; label: string; category: string };

const FIELD_INPUT_CLASS =
  'h-[50px] w-full rounded-[12px] bg-auth-input px-4 py-[15px] font-outfit text-[16px] text-auth-placeholder outline-none focus:outline-none';

const FIELD_LABEL_CLASS = 'mb-[6px] block font-outfit text-[13px] font-semibold text-dash-label-text';

const FIELD_TEXTAREA_CLASS = `${FIELD_INPUT_CLASS} h-[137px] resize-none py-[15px]`;

// Mirrors apps/backend/src/services/skills-validation.service.ts's PROFILE_SKILLS_MIN.
const PROFILE_SKILLS_MIN = 3;

// Mirrors MIN_SIGNUP_AGE in RegisterPanel.tsx / user-provisioning.service.ts's
// signup age-gate — this screen needs the same 18+ minimum on DOB edits.
const MIN_PROFILE_AGE = 18;

const EXPERIENCE_BANDS: { value: ExperienceBand; label: string }[] = [
  { value: '0-2', label: 'Early career (0-2 years)' },
  { value: '3-5', label: 'Mid-Level (3-5 years)' },
  { value: '6-10', label: 'Senior (6-10 years)' },
  { value: '10-15', label: 'Expert (10-15 years)' },
  { value: '15+', label: 'Executive (15+ years)' },
];

function Field({
  id,
  label,
  ...inputProps
}: { id: string; label: string } & ComponentProps<'input'>) {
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
  const { isLoaded, isSignedIn } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [designation, setDesignation] = useState('');
  const [company, setCompany] = useState('');
  const [aboutMe, setAboutMe] = useState('');
  const [industry, setIndustry] = useState('');
  const [experience, setExperience] = useState<ExperienceBand | ''>('');
  const [targetRole, setTargetRole] = useState('');
  const [careerGoal, setCareerGoal] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState('');
  const [skillSuggestions, setSkillSuggestions] = useState<SkillSuggestion[]>([]);
  const [skillSuggestionsOpen, setSkillSuggestionsOpen] = useState(false);
  const [skillHighlightIndex, setSkillHighlightIndex] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('');
  const [languages, setLanguages] = useState<string[]>([]);

  const dobAge = dob ? computeAge(dob) : null;
  const isDobUnderage = dobAge !== null && dobAge < MIN_PROFILE_AGE;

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
        const [first, ...rest] = p.name.trim().split(/\s+/);
        setFirstName(first ?? '');
        setLastName(rest.join(' '));
        setDesignation(p.currentRole ?? '');
        setCompany(p.currentCompany ?? '');
        setAboutMe(p.bio ?? '');
        setIndustry(p.industry ?? '');
        setExperience(p.yearsExperience ?? '');
        setTargetRole(p.targetRole ?? '');
        setCareerGoal(p.careerAmbition ?? '');
        setSkills(p.skills);
        setAvatarUrl(p.photoUrl);
        setDob(p.dateOfBirth ?? '');
        setGender(p.gender ?? '');
        setLanguages(p.languages ?? []);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  // Typeahead against the real skills catalog (/api/skills/search) — the profile
  // PATCH endpoint only accepts catalog skill keys/labels (422 invalid_skill_keys
  // otherwise), so free text needs to resolve to a real suggestion to save cleanly.
  useEffect(() => {
    const q = skillDraft.trim();
    if (q.length < 2) {
      setSkillSuggestions([]);
      setSkillSuggestionsOpen(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await authedFetch(
          `${config.NEXT_PUBLIC_API_URL}/api/skills/search?q=${encodeURIComponent(q)}&limit=8`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { results?: SkillSuggestion[] };
        if (!cancelled && data.results) {
          setSkillSuggestions(data.results);
          setSkillSuggestionsOpen(data.results.length > 0);
          setSkillHighlightIndex(0);
        }
      } catch {
        // suggestions are best-effort
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [skillDraft]);

  function addSkill(value: string) {
    const trimmed = value.trim();
    if (trimmed && !skills.includes(trimmed)) setSkills((prev) => [...prev, trimmed]);
    setSkillDraft('');
    setSkillSuggestions([]);
    setSkillSuggestionsOpen(false);
  }

  function handleSkillKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const visible = skillSuggestionsOpen ? skillSuggestions.filter((s) => !skills.includes(s.label)) : [];

    if (event.key === 'ArrowDown' && visible.length > 0) {
      event.preventDefault();
      setSkillHighlightIndex((i) => (i + 1) % visible.length);
      return;
    }
    if (event.key === 'ArrowUp' && visible.length > 0) {
      event.preventDefault();
      setSkillHighlightIndex((i) => (i - 1 + visible.length) % visible.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const picked = visible[Math.min(skillHighlightIndex, visible.length - 1)];
      addSkill(picked ? picked.label : skillDraft);
      return;
    }
    if (event.key === 'Escape') setSkillSuggestionsOpen(false);
  }

  function addLanguage(lang: string) {
    if (lang && !languages.includes(lang)) setLanguages((prev) => [...prev, lang]);
  }

  async function handleAvatarChange(file: File) {
    setAvatarUploading(true);
    try {
      const { avatarUrl: newUrl } = await uploadAvatar(file);
      setAvatarUrl(newUrl);
    } catch {
      setSaveError('Could not upload photo. Please try a different image.');
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleSave() {
    if (isDobUnderage) {
      setSaveError('You must be 18 or older.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await patchUserProfile({
        name: `${firstName.trim()} ${lastName.trim()}`.trim(),
        currentRole: designation.trim() || null,
        currentCompany: company.trim() || null,
        bio: aboutMe.trim() || null,
        industry: industry.trim() || null,
        yearsExperience: experience || null,
        targetRole: targetRole.trim() || null,
        careerAmbition: careerGoal.trim() || null,
        skills,
        dateOfBirth: dob || null,
        gender: gender || null,
        languages,
      });
      router.push('/settings-profile');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setSaveError(
        code === 'invalid_skill_keys'
          ? "One or more skills aren't recognized — pick a suggestion from the list instead of free text."
          : code === 'too_few_skills'
            ? `Please add at least ${PROFILE_SKILLS_MIN} skills.`
            : code === 'too_many_skills'
              ? 'You have too many skills — please remove a few.'
              : 'Could not save your changes. Please try again.',
      );
      setSaving(false);
    }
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
            <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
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
            <p className="font-outfit text-sm text-dash-text-quiet">Sign in to edit your profile.</p>
          ) : error || !profile ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your profile.</p>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              {/* Personal information */}
              <section
                aria-label="Personal information"
                className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-6 lg:rounded-[40px] lg:p-8"
              >
                <div className="flex flex-col gap-6 sm:flex-row">
                  <div className="relative shrink-0 self-center sm:self-start">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt={profile.name}
                        className="h-[140px] w-[140px] rounded-full object-cover sm:h-[167px] sm:w-[167px]"
                      />
                    ) : (
                      <div className="flex h-[140px] w-[140px] items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-3xl font-bold uppercase text-text-primary sm:h-[167px] sm:w-[167px]">
                        {initialsFromName(profile.name)}
                      </div>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void handleAvatarChange(file);
                        event.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      aria-label="Change profile photo"
                      disabled={avatarUploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-dash-panel-bg disabled:opacity-60"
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
                      <Field
                        id="first-name"
                        label="First Name"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                      />
                      <Field
                        id="last-name"
                        label="Last Name"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <Field
                        id="designation"
                        label="Designation"
                        value={designation}
                        onChange={(e) => setDesignation(e.target.value)}
                      />
                      <Field id="company" label="Company" value={company} onChange={(e) => setCompany(e.target.value)} />
                    </div>

                    <div>
                      <label htmlFor="about-me" className={FIELD_LABEL_CLASS}>
                        About Me
                      </label>
                      <textarea
                        id="about-me"
                        className={FIELD_TEXTAREA_CLASS}
                        value={aboutMe}
                        onChange={(e) => setAboutMe(e.target.value)}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div className="relative">
                        <label htmlFor="dob" className={FIELD_LABEL_CLASS}>
                          DOB
                        </label>
                        <input
                          id="dob"
                          type="date"
                          max={new Date().toISOString().slice(0, 10)}
                          className={`${FIELD_INPUT_CLASS} pr-10 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0`}
                          value={dob}
                          onChange={(e) => setDob(e.target.value)}
                        />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/images/profile-dob-calendar-icon.png"
                          alt=""
                          className="pointer-events-none absolute bottom-[13px] right-4 h-[19px] w-[19px] object-contain"
                          aria-hidden
                        />
                        {isDobUnderage && (
                          <p className="mt-1 font-outfit text-xs text-accent-red">You must be 18 or older.</p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="gender" className={FIELD_LABEL_CLASS}>
                          Gender
                        </label>
                        <div className="relative">
                          <select
                            id="gender"
                            value={gender}
                            onChange={(e) => setGender(e.target.value)}
                            className={`${FIELD_INPUT_CLASS} cursor-pointer appearance-none pr-10`}
                          >
                            <option value="">Not set</option>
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
                      <div className="relative">
                        <select
                          id="languages"
                          value=""
                          onChange={(e) => addLanguage(e.target.value)}
                          className={`${FIELD_INPUT_CLASS} cursor-pointer appearance-none pr-10`}
                        >
                          <option value="" disabled>Add Language</option>
                          {LANGUAGE_OPTIONS.filter((lang) => !languages.includes(lang)).map((lang) => (
                            <option key={lang} value={lang}>{lang}</option>
                          ))}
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
                  <Field id="industry" label="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)} />
                  <div>
                    <label htmlFor="experience" className={FIELD_LABEL_CLASS}>
                      Experience
                    </label>
                    <select
                      id="experience"
                      value={experience}
                      onChange={(e) => setExperience(e.target.value as ExperienceBand)}
                      className={`${FIELD_INPUT_CLASS} cursor-pointer appearance-none`}
                    >
                      <option value="">Not set</option>
                      {EXPERIENCE_BANDS.map((band) => (
                        <option key={band.value} value={band.value}>
                          {band.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Field
                    id="target-role"
                    label="Target Role"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                  />
                </div>

                <div className="mt-6">
                  <label htmlFor="career-goal" className={FIELD_LABEL_CLASS}>
                    Career Goal
                  </label>
                  <textarea
                    id="career-goal"
                    rows={4}
                    className={FIELD_TEXTAREA_CLASS}
                    value={careerGoal}
                    onChange={(e) => setCareerGoal(e.target.value)}
                  />
                </div>

                <div className="mt-6">
                  <label htmlFor="skills" className={FIELD_LABEL_CLASS}>
                    Skills <span className="font-normal text-dash-text-faint">(minimum {PROFILE_SKILLS_MIN})</span>
                  </label>
                  <div className="relative">
                    <input
                      id="skills"
                      className={FIELD_INPUT_CLASS}
                      placeholder="Add New"
                      value={skillDraft}
                      onChange={(e) => setSkillDraft(e.target.value)}
                      onKeyDown={handleSkillKeyDown}
                      onBlur={() => setSkillSuggestionsOpen(false)}
                      autoComplete="off"
                    />
                    {skillSuggestionsOpen && (
                      <ul className="absolute left-0 right-0 top-[54px] z-10 max-h-56 overflow-y-auto rounded-[12px] border border-dash-panel-border bg-dash-panel-bg py-1 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.2)]">
                        {skillSuggestions
                          .filter((s) => !skills.includes(s.label))
                          .map((suggestion, index) => (
                            <li key={suggestion.key}>
                              <button
                                type="button"
                                // onMouseDown (not onClick) fires before the input's onBlur closes the dropdown.
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  addSkill(suggestion.label);
                                }}
                                className={`flex w-full items-center justify-between px-4 py-2 text-left font-outfit text-sm ${
                                  index === skillHighlightIndex ? 'bg-dash-insight-tag-bg text-white' : 'text-auth-placeholder'
                                }`}
                              >
                                {suggestion.label}
                                <span className="text-xs text-dash-text-faint">{suggestion.category}</span>
                              </button>
                            </li>
                          ))}
                      </ul>
                    )}
                  </div>
                  {skills.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {skills.map((skill) => (
                        <EditableTag
                          key={skill}
                          label={prettifySkillKey(skill)}
                          onRemove={() => setSkills((items) => items.filter((item) => item !== skill))}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {saveError && <p className="mt-6 font-outfit text-sm text-accent-red">{saveError}</p>}

                <div className="mt-8 flex justify-end">
                  <button
                    type="button"
                    disabled={saving || isDobUnderage}
                    onClick={() => void handleSave()}
                    className="flex h-[44px] items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-6 font-outfit text-[16px] text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                  >
                    {saving ? 'Saving…' : 'Save Changes'}
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
