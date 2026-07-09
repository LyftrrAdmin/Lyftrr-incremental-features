'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { config } from '@/config';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { authedFetch } from '@/lib/authed-fetch';
import { EXPERIENCE_BANDS, type ExperienceBand } from '@lyftrr/types';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const AVATAR_COLORS = ['#f97316', '#ec4899', '#3b82f6', '#10b981', '#f59e0b'];

const MIN_SKILLS = 3;
const MAX_SKILL_LENGTH = 60;

type SkillSuggestion = { key: string; label: string; category: string };

// Mirrors the backend's slugifySkillKey rule: the text must reduce to a valid
// skill key (letters/numbers, starting with a letter). Emoji/symbol-only or
// overlong entries are rejected here instead of failing at the review step.
function isValidSkillText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_SKILL_LENGTH) return false;
  const slug = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return /^[a-z][a-z0-9_]{0,63}$/.test(slug);
}

type ParseResumeResponse = {
  success?: boolean;
  error?: string;
  message?: string;
  current_role?: string;
  role?: string;
  current_company?: string;
  company?: string;
  years_experience?: number | null;
  current_skills?: string[];
  skills?: string[];
  industry?: string | null;
  professional_function?: string | null;
};

function mapYearsToExpBand(years: number): ExperienceBand | null {
  if (years <= 2) return '0-2';
  if (years <= 5) return '3-5';
  if (years <= 10) return '6-10';
  if (years <= 15) return '10-15';
  return '15+';
}

function parseResumeErrorMessage(status: number, body: ParseResumeResponse): string {
  switch (body.error) {
    case 'unauthorized': return 'Please sign in again to upload a resume.';
    case 'consent_required': return 'Please accept the privacy notice before uploading.';
    case 'user_not_found': return 'Account not found. Try signing out and back in.';
    case 'file_too_large': return 'Resume file is too large.';
    case 'resume_file_required': return 'Please choose a PDF or DOCX file.';
    case 'resume_parse_input_error': return body.message ?? 'Could not read that file. Try another or fill in manually.';
    case 'resume_parse_failed': return 'Resume parsing is unavailable. Please fill in manually.';
    default: break;
  }
  if (body.message) return body.message;
  return status === 401 ? 'Please sign in to upload a resume.' : 'Could not parse resume. Please fill in manually.';
}

const C = {
  subtitle:   '#A9A5A5',
  inputBg:    'rgba(18,23,30,0.5)',
  inputBorder:'#3A3A3D',
  label:      '#A9A5A5',
  placeholder:'#5B5B5B',
  cardBg:     'rgba(18,23,30,0.4)',
} as const;

export default function RiserStep1Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const { getToken } = useAuth();
  const router = useRouter();

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [currentRole, setCurrentRole] = useState((state.riserData?.current_role as string) ?? '');
  const [company, setCompany] = useState((state.riserData?.current_company as string) ?? '');
  const [selectedExp, setSelectedExp] = useState<ExperienceBand | ''>(
    (state.riserData?.years_experience as ExperienceBand) ?? '',
  );
  const [skills, setSkills] = useState<string[]>(
    (state.riserData?.skills as string[] | undefined) ?? [],
  );
  const [skillInput, setSkillInput] = useState('');
  const [skillError, setSkillError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SkillSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const role = state.riserData?.current_role as string | undefined;
    const co = state.riserData?.current_company as string | undefined;
    const exp = state.riserData?.years_experience as ExperienceBand | undefined;
    const sk = (state.riserData?.skills ?? state.riserData?.current_skills) as string[] | undefined;
    if (role && !currentRole) setCurrentRole(role);
    if (co && !company) setCompany(co);
    if (exp && EXPERIENCE_BANDS.includes(exp)) setSelectedExp(exp);
    if (sk?.length && !skills.length) setSkills(sk);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.riserData]);

  const applyParsedResume = useCallback((data: ParseResumeResponse) => {
    const role = data.current_role ?? data.role;
    const co = data.current_company ?? data.company;
    const parsedSkills = data.current_skills ?? data.skills;

    if (role) setCurrentRole(role);
    if (co) setCompany(co);
    if (data.years_experience != null && Number.isFinite(data.years_experience)) {
      const band = mapYearsToExpBand(Number(data.years_experience));
      if (band) setSelectedExp(band);
    }
    if (parsedSkills?.length) {
      setSkills(prev => {
        const merged = [...prev];
        parsedSkills.forEach(s => { if (!merged.includes(s)) merged.push(s); });
        return merged;
      });
    }
    if (store) {
      const updatedData: Record<string, unknown> = {};
      if (role) updatedData.current_role = role;
      if (co) updatedData.current_company = co;
      if (parsedSkills?.length) { updatedData.skills = parsedSkills; updatedData.skills_from_resume = true; }
      if (data.industry) updatedData.industry = data.industry;
      if (data.professional_function) updatedData.professional_function = data.professional_function;
      if (Object.keys(updatedData).length > 0) {
        store.updateRiserData(updatedData as Parameters<typeof store.updateRiserData>[0]);
        store.setConsentGiven(true);
      }
    }
  }, [store]);

  async function requestResumeParse(file: File) {
    const formData = new FormData();
    formData.append('resume', file);
    const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/parse-resume`, {
      method: 'POST', headers: {}, body: formData,
    });
    const data = (await res.json().catch(() => ({}))) as ParseResumeResponse;
    return { res, data };
  }

  async function ensureConsent(): Promise<boolean> {
    const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/consent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ privacyNoticeVersion: PRIVACY_NOTICE_VERSION }),
    });
    return res.ok || res.status === 409;
  }

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const token = await getToken();
      if (!token) { setUploadError('Please sign in to upload a resume.'); return; }

      let { res, data } = await requestResumeParse(file);
      if (res.status === 403 && data.error === 'consent_required' && userId) {
        const consented = await ensureConsent();
        if (consented) ({ res, data } = await requestResumeParse(file));
      }
      if (!res.ok) throw new Error(parseResumeErrorMessage(res.status, data));
      applyParsedResume(data);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not parse resume. Please fill in manually.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  // Typeahead: verified-catalog recommendations from /api/skills/search.
  // Free text is still accepted (backend stores it as an unverified skill).
  useEffect(() => {
    const q = skillInput.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setSuggestionsOpen(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await authedFetch(
          `${config.NEXT_PUBLIC_API_URL}/api/skills/search?q=${encodeURIComponent(q)}&limit=8`,
          { method: 'GET' },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { results?: SkillSuggestion[] };
        if (!cancelled && data.results) {
          setSuggestions(data.results);
          setSuggestionsOpen(data.results.length > 0);
          setHighlightIndex(0);
        }
      } catch {
        // suggestions are best-effort; free text entry still works
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [skillInput]);

  function addSkill(raw: string) {
    const trimmed = raw.trim().replace(/,$/, '');
    if (!trimmed) return;
    if (!isValidSkillText(trimmed)) {
      setSkillError(
        trimmed.length > MAX_SKILL_LENGTH
          ? `Skills must be at most ${MAX_SKILL_LENGTH} characters`
          : 'Skills must contain letters or numbers (no symbols/emoji only)',
      );
      setSuggestions([]);
      setSuggestionsOpen(false);
      return;
    }
    setSkillError(null);
    if (!skills.includes(trimmed)) setSkills(prev => [...prev, trimmed]);
    setSuggestions([]);
    setSuggestionsOpen(false);
  }

  function handleSkillKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const visible = suggestionsOpen
      ? suggestions.filter(s => !skills.includes(s.label))
      : [];

    if (e.key === 'ArrowDown' && visible.length > 0) {
      e.preventDefault();
      setHighlightIndex(i => (i + 1) % visible.length);
      return;
    }
    if (e.key === 'ArrowUp' && visible.length > 0) {
      e.preventDefault();
      setHighlightIndex(i => (i - 1 + visible.length) % visible.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Enter accepts the highlighted suggestion when the dropdown is open —
      // typing "reac" + Enter must become "React", not a junk free-text skill.
      const picked = visible[Math.min(highlightIndex, visible.length - 1)];
      addSkill(picked ? picked.label : skillInput);
      setSkillInput('');
      return;
    }
    if (e.key === ',') {
      // Comma is the explicit "add my custom text as-is" action
      e.preventDefault();
      addSkill(skillInput);
      setSkillInput('');
      return;
    }
    if (e.key === 'Escape') setSuggestionsOpen(false);
  }

  function removeSkill(skill: string) {
    setSkills(prev => prev.filter(s => s !== skill));
  }

  function handleProceed() {
    if (!store || !userId || isSubmitting) return;
    setIsSubmitting(true);
    store.updateRiserData({
      current_role: currentRole.trim(),
      current_company: company.trim() || undefined,
      years_experience: selectedExp !== '' ? selectedExp : undefined,
      skills,
    } as Parameters<typeof store.updateRiserData>[0]);
    saveDraft(userId, 'riser', 1, {
      ...store.getState().riserData,
      _resumeStep: '/onboarding/riser/step-2',
    }).catch(() => {});
    router.push('/onboarding/riser/step-2');
  }

  if (!store || !userId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10">

      {/* Ambient glows */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      {/* Card row */}
      <div className="flex flex-1 w-full gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto min-h-0">

        {/* Left brand panel */}
        <div className="hidden lg:flex flex-[689_0_0] max-w-[689px] flex-col justify-between relative overflow-hidden bg-[rgba(18,23,30,0.5)] border border-auth-border backdrop-blur-[6px] rounded-[40px] px-8 py-10 xl:px-10 xl:py-16 2xl:px-14 2xl:py-24">
          <div className="absolute inset-0 bg-[url(/lyftrr-bg-1.png)] bg-cover bg-center rounded-[40px] pointer-events-none" />
          <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(8,10,11,0)_0%,var(--color-auth-bg)_100%)] rounded-[40px] pointer-events-none" />

          <div className="relative z-10">
            <p className="font-outfit font-normal text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-auth-text">Welcome to</p>
            <p className="font-outfit font-bold text-xl xl:text-2xl 2xl:text-[30px] leading-tight brand-gradient-text">Lyftrr</p>
          </div>

          <div className="relative z-10 flex flex-col gap-5 xl:gap-6 2xl:gap-7">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-brand-green">★</span>
                <span className="font-outfit font-normal text-sm xl:text-[16px] text-auth-text">Trustpilot</span>
              </div>
              <div className="flex items-center gap-3 mb-1">
                <span className="font-outfit font-normal text-3xl xl:text-[40px] leading-none text-auth-text">4.8</span>
                <div className="flex gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className="text-brand-green">★</span>
                  ))}
                </div>
              </div>
              <p className="font-outfit font-normal text-sm xl:text-[16px] text-auth-muted">1,250+ reviews</p>
            </div>
            <div>
              <p className="font-outfit font-semibold text-xl xl:text-2xl 2xl:text-[30px] leading-snug text-auth-text">
                Trusted by thousands of users
              </p>
              <p className="font-outfit font-normal text-sm xl:text-[16px] leading-relaxed text-auth-dim mt-2">
                Join a community that&apos;s already building better careers, together
              </p>
            </div>
            <div className="inline-flex items-center gap-3 h-[54px] xl:h-[62px] bg-[linear-gradient(180deg,rgba(234,234,234,0.15)_0%,rgba(234,234,234,0.25)_100%)] backdrop-blur-sm rounded-2xl px-5 xl:pl-7 xl:pr-5 w-fit">
              <div className="flex">
                {AVATAR_COLORS.map((color, i) => (
                  <div key={i} className="size-7 xl:size-[34px] rounded-full border-[1.41px] border-auth-avatar-ring shrink-0"
                    style={{ background: color, marginLeft: i === 0 ? 0 : -8 }} />
                ))}
              </div>
              <div>
                <p className="font-outfit text-sm font-bold text-white leading-5 m-0">20K+</p>
                <p className="font-outfit text-xs font-normal text-auth-faint leading-4 m-0">Users</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right card */}
        <div className="flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] min-w-0 overflow-hidden">
          <div className="flex flex-col flex-1 overflow-y-auto px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[72px]">

            {/* Logo */}
            <img src="/logo.svg" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start mb-6 xl:mb-8" />

            {/* 5-segment progress bar — step 2 of 5 (3 active) */}
            <div className="flex gap-2 mb-8" role="progressbar" aria-valuenow={2} aria-valuemax={5}>
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className={`h-[3px] flex-1 rounded-[1px] ${i <= 3 ? 'brand-gradient-bg' : 'bg-elevated'}`} />
              ))}
            </div>

            {/* Heading */}
            <h1 className="font-outfit font-medium text-3xl xl:text-[36px] leading-tight text-white m-0 mb-2">
              Let&apos;s get you onboard
            </h1>
            <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>
              Let&apos;s see where you are right now
            </p>

            {/* Resume upload */}
            <div
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-4 rounded-xl border cursor-pointer mb-5 xl:mb-6 px-5 py-4 transition-colors hover:border-brand-cyan"
              style={{ background: C.cardBg, borderColor: C.inputBorder }}
            >
              <div className="flex-1 min-w-0">
                <p className="font-outfit font-medium text-sm text-white m-0">
                  {uploading ? 'Parsing your resume…' : 'Upload Your Resume (Optional)'}
                </p>
                {uploadError ? (
                  <p className="font-urbanist text-xs text-accent-red m-0 mt-0.5">{uploadError}</p>
                ) : (
                  <p className="font-urbanist text-xs m-0 mt-0.5" style={{ color: C.subtitle }}>
                    You can upload PDF or DOCS file, it autofills your profile
                  </p>
                )}
              </div>
              {uploading ? (
                <svg className="shrink-0 w-5 h-5 text-brand-cyan animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
              ) : (
                <svg className="shrink-0 w-5 h-5" viewBox="0 0 20 20" fill="none" style={{ color: C.subtitle }}>
                  <rect x="3" y="14" width="14" height="2" rx="1" fill="currentColor" />
                  <path d="M10 3v9M6.5 6.5L10 3l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <input ref={fileRef} type="file" accept=".pdf,.docx" onChange={handleResumeUpload} className="hidden" />

            {/* Current Role + Company — 2 col */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="flex flex-col gap-1.5">
                <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Current Role</label>
                <input
                  type="text"
                  value={currentRole}
                  onChange={e => setCurrentRole(e.target.value)}
                  placeholder="Enter"
                  className="h-[52px] rounded-xl border px-4 font-urbanist text-[16px] text-white outline-none transition-colors"
                  style={{ background: C.inputBg, borderColor: C.inputBorder }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Company</label>
                <input
                  type="text"
                  value={company}
                  onChange={e => setCompany(e.target.value)}
                  placeholder="Enter"
                  className="h-[52px] rounded-xl border px-4 font-urbanist text-[16px] text-white outline-none transition-colors"
                  style={{ background: C.inputBg, borderColor: C.inputBorder }}
                />
              </div>
            </div>

            {/* Experience dropdown */}
            <div className="flex flex-col gap-1.5 mb-4">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Experience</label>
              <div className="relative">
                <select
                  value={selectedExp}
                  onChange={e => setSelectedExp(e.target.value as ExperienceBand | '')}
                  className="w-full h-[52px] appearance-none rounded-xl border px-4 pr-10 font-urbanist text-[16px] outline-none transition-colors cursor-pointer"
                  style={{
                    background: C.inputBg,
                    borderColor: C.inputBorder,
                    color: selectedExp ? '#fff' : C.placeholder,
                  }}
                >
                  <option value="" disabled style={{ color: C.placeholder }}>Select</option>
                  {EXPERIENCE_BANDS.map(b => (
                    <option key={b} value={b} style={{ background: '#1c1c1e', color: '#fff' }}>
                      {b} years
                    </option>
                  ))}
                </select>
                <svg className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none w-4 h-4" viewBox="0 0 16 16" fill="none" style={{ color: C.subtitle }}>
                  <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>

            {/* Skills */}
            <div className="flex flex-col gap-1.5 mb-6 xl:mb-8">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Skills</label>
              <div className="relative">
                <input
                  type="text"
                  value={skillInput}
                  onChange={e => { setSkillInput(e.target.value); setSkillError(null); }}
                  onKeyDown={handleSkillKeyDown}
                  onBlur={() => {
                    // Delay so a suggestion mousedown/click can run first
                    setTimeout(() => setSuggestionsOpen(false), 150);
                    if (skillInput.trim() && !suggestionsOpen) { addSkill(skillInput); setSkillInput(''); }
                  }}
                  placeholder="Add Skills"
                  className="w-full h-[52px] rounded-xl border px-4 font-urbanist text-[16px] text-white outline-none transition-colors"
                  style={{ background: C.inputBg, borderColor: C.inputBorder }}
                />
                {suggestionsOpen && suggestions.length > 0 && (
                  <div
                    className="absolute left-0 right-0 top-[56px] z-20 rounded-xl border overflow-hidden backdrop-blur-md"
                    style={{ background: 'rgba(18,23,30,0.97)', borderColor: C.inputBorder }}
                  >
                    {suggestions.filter(s => !skills.includes(s.label)).map((s, i) => (
                      <button
                        key={s.key}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          addSkill(s.label);
                          setSkillInput('');
                        }}
                        onMouseEnter={() => setHighlightIndex(i)}
                        className={`w-full flex items-center justify-between px-4 py-2.5 border-none cursor-pointer text-left transition-colors ${i === highlightIndex ? 'bg-white/10' : 'bg-transparent hover:bg-white/5'}`}
                      >
                        <span className="font-urbanist text-sm text-white">{s.label}</span>
                        <span className="font-urbanist text-xs capitalize" style={{ color: C.placeholder }}>{s.category}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {skills.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-1">
                  {skills.map(skill => (
                    <div
                      key={skill}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-lg border text-sm font-outfit font-medium text-white"
                      style={{ background: 'rgba(11,155,193,0.12)', borderColor: 'rgba(11,155,193,0.4)' }}
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => removeSkill(skill)}
                        className="bg-transparent border-none cursor-pointer p-0 leading-none opacity-60 hover:opacity-100 transition-opacity"
                        style={{ color: '#fff' }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {skillError ? (
                <p className="font-urbanist text-xs m-0 mt-0.5 text-accent-red">{skillError}</p>
              ) : (
                <p className="font-urbanist text-xs m-0 mt-0.5" style={{ color: skills.length < MIN_SKILLS ? '#f59e0b' : C.placeholder }}>
                  {skills.length < MIN_SKILLS
                    ? `Add at least ${MIN_SKILLS} skills (${skills.length}/${MIN_SKILLS}) — Enter picks a suggestion, comma adds your own`
                    : 'Enter picks a suggestion, comma adds your own'}
                </p>
              )}
            </div>

            {/* Proceed */}
            <button
              onClick={handleProceed}
              disabled={isSubmitting || skills.length < MIN_SKILLS}
              className="w-full h-[50px] xl:h-[54px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 bg-auth-btn"
            >
              {isSubmitting ? 'Saving…' : 'Proceed'}
            </button>

          </div>
        </div>

      </div>
    </div>
  );
}
