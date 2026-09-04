'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/clerk-react';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { PRIVACY_NOTICE_VERSION, PROFILE_SKILLS_MIN, PROFILE_SKILLS_MAX } from '@lyftrr/constants';
import { config } from '@/config';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { authedFetch } from '@/lib/authed-fetch';
import { EXPERIENCE_BANDS, type ExperienceBand } from '@lyftrr/types';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const MIN_SKILLS = PROFILE_SKILLS_MIN;
const MAX_SKILLS = PROFILE_SKILLS_MAX;
const MAX_SKILL_LENGTH = 60;

type SkillSuggestion = { key: string; label: string; category: string };
// Source is local-UI-only (not part of the RiserStepData wire contract) —
// purely for the "cyan = your own text, not a catalog pick" chip styling.
type SkillChip = { label: string; source: 'catalog' | 'manual' };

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
  const [skills, setSkills] = useState<SkillChip[]>(
    ((state.riserData?.skills as string[] | undefined) ?? []).map((label) => ({
      label,
      source: 'manual' as const,
    })),
  );
  const [skillInput, setSkillInput] = useState('');
  const [skillError, setSkillError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SkillSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  // -1 = nothing explicitly highlighted yet (dropdown just opened) — only a
  // real navigation (arrow keys/hover) sets a genuine index. Enter must not
  // silently substitute suggestion[0] just because the dropdown happens to
  // be open (DRIFT/QA TC_017).
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(
    (state.riserData as Record<string, unknown> | undefined)?.['resume_filename'] as string ?? null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Required-field warnings must only appear after the user has acted on that
  // field (blur) or tried to proceed — showing them on first load, before any
  // interaction, was inconsistent with step 2 (QA report).
  const [touched, setTouched] = useState({ currentRole: false, company: false, experience: false });
  function markTouched(field: keyof typeof touched) {
    setTouched(prev => (prev[field] ? prev : { ...prev, [field]: true }));
  }

  useEffect(() => {
    const role = state.riserData?.current_role as string | undefined;
    const co = state.riserData?.current_company as string | undefined;
    const exp = state.riserData?.years_experience as ExperienceBand | undefined;
    const sk = (state.riserData?.skills ?? state.riserData?.current_skills) as string[] | undefined;
    const resumeName = (state.riserData as Record<string, unknown> | undefined)?.['resume_filename'] as string | undefined;
    if (role && !currentRole) setCurrentRole(role);
    if (co && !company) setCompany(co);
    if (exp && EXPERIENCE_BANDS.includes(exp)) setSelectedExp(exp);
    if (sk?.length && !skills.length) setSkills(sk.map((label) => ({ label, source: 'manual' as const })));
    if (resumeName && !uploadedFileName) setUploadedFileName(resumeName);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.riserData]);

  const applyParsedResume = useCallback((data: ParseResumeResponse, fileName?: string) => {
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
        parsedSkills.forEach(s => { if (!merged.some((m) => m.label === s)) merged.push({ label: s, source: 'manual' }); });
        return merged;
      });
    }
    if (fileName) setUploadedFileName(fileName);
    if (store) {
      const updatedData: Record<string, unknown> = {};
      if (role) updatedData.current_role = role;
      if (co) updatedData.current_company = co;
      if (parsedSkills?.length) { updatedData.skills = parsedSkills; updatedData.skills_from_resume = true; }
      if (data.industry) updatedData.industry = data.industry;
      if (data.professional_function) updatedData.professional_function = data.professional_function;
      // resume_filename isn't part of the RiserStepData wire contract — it's
      // stashed the same way skills_from_resume already is above, purely so
      // the upload-success indicator survives back-navigation (persisted via
      // the same localStorage-backed store as everything else on this page).
      if (fileName) updatedData.resume_filename = fileName;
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
      applyParsedResume(data, file.name);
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
          setHighlightIndex(-1);
        }
      } catch {
        // suggestions are best-effort; free text entry still works
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [skillInput]);

  function addSkill(raw: string, source: 'catalog' | 'manual' = 'manual') {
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
    if (skills.length >= MAX_SKILLS) {
      setSkillError(`You can add up to ${MAX_SKILLS} skills`);
      setSuggestions([]);
      setSuggestionsOpen(false);
      return;
    }
    setSkillError(null);
    if (!skills.some((s) => s.label === trimmed)) setSkills(prev => [...prev, { label: trimmed, source }]);
    setSuggestions([]);
    setSuggestionsOpen(false);
  }

  function handleSkillKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const visible = suggestionsOpen
      ? suggestions.filter(s => !skills.some((sk) => sk.label === s.label))
      : [];

    if (e.key === 'ArrowDown' && visible.length > 0) {
      e.preventDefault();
      setHighlightIndex(i => (i < 0 ? 0 : (i + 1) % visible.length));
      return;
    }
    if (e.key === 'ArrowUp' && visible.length > 0) {
      e.preventDefault();
      setHighlightIndex(i => (i < 0 ? visible.length - 1 : (i - 1 + visible.length) % visible.length));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Only substitute the highlighted suggestion when the user actually
      // navigated to one (arrow keys/hover, highlightIndex >= 0) — previously
      // Enter always grabbed suggestion[0] the instant the dropdown was open,
      // silently swapping in a different skill than the one typed (QA TC_017).
      const picked = highlightIndex >= 0 ? visible[Math.min(highlightIndex, visible.length - 1)] : undefined;
      addSkill(picked ? picked.label : skillInput, picked ? 'catalog' : 'manual');
      setSkillInput('');
      return;
    }
    if (e.key === ',') {
      // Comma is the explicit "add my custom text as-is" action
      e.preventDefault();
      addSkill(skillInput, 'manual');
      setSkillInput('');
      return;
    }
    if (e.key === 'Escape') setSuggestionsOpen(false);
  }

  function removeSkill(label: string) {
    setSkills(prev => prev.filter(s => s.label !== label));
  }

  // Previously only skills gated Proceed — current_role/years_experience/company
  // had no required-field enforcement at all, so the button stayed clickable
  // with them empty (QA TC_013 / new Issues-sheet entry: Company left mandatory
  // out of that same fix).
  const missingRequiredFields =
    !currentRole.trim() || !company.trim() || selectedExp === '' || skills.length < MIN_SKILLS;

  function handleProceed() {
    if (!store || !userId || isSubmitting || missingRequiredFields) return;
    setIsSubmitting(true);
    store.updateRiserData({
      current_role: currentRole.trim(),
      current_company: company.trim(),
      years_experience: selectedExp,
      skills: skills.map((s) => s.label),
    } as Parameters<typeof store.updateRiserData>[0]);
    saveDraft(userId, 'riser', 1, {
      ...store.getState().riserData,
      _resumeStep: '/onboarding/riser/step-2',
    }).catch(() => {});
    router.push('/onboarding/riser/step-2');
  }

  if (!store || !userId) return null;

  return (
    <div className="flex flex-col flex-1 overflow-y-auto px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[72px]">

            {/* Logo */}
            <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start mb-6 xl:mb-8" />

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
                <p className="font-outfit font-medium text-sm text-white m-0 truncate">
                  {uploading
                    ? 'Parsing your resume…'
                    : uploadedFileName
                      ? uploadedFileName
                      : 'Upload Your Resume (Optional)'}
                </p>
                {uploadError ? (
                  <p className="font-urbanist text-xs text-accent-red m-0 mt-0.5">{uploadError}</p>
                ) : (
                  <p className="font-urbanist text-xs m-0 mt-0.5" style={{ color: C.subtitle }}>
                    {uploadedFileName && !uploading
                      ? 'Uploaded — click to replace'
                      : 'You can upload PDF or DOCS file, it autofills your profile'}
                  </p>
                )}
              </div>
              {uploading ? (
                <svg className="shrink-0 w-5 h-5 text-brand-cyan animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
              ) : uploadedFileName ? (
                <svg className="shrink-0 w-5 h-5 text-brand-cyan" viewBox="0 0 20 20" fill="none">
                  <circle cx="10" cy="10" r="9" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M6 10.5l2.5 2.5L14 7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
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
                  onBlur={() => markTouched('currentRole')}
                  placeholder="Enter"
                  className="h-[52px] rounded-xl border px-4 font-urbanist text-[16px] text-white outline-none transition-colors"
                  style={{ background: C.inputBg, borderColor: C.inputBorder }}
                />
                {touched.currentRole && !currentRole.trim() && (
                  <p className="font-urbanist text-xs m-0" style={{ color: '#f59e0b' }}>Required</p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Company</label>
                <input
                  type="text"
                  value={company}
                  onChange={e => setCompany(e.target.value)}
                  onBlur={() => markTouched('company')}
                  placeholder="Enter"
                  className="h-[52px] rounded-xl border px-4 font-urbanist text-[16px] text-white outline-none transition-colors"
                  style={{ background: C.inputBg, borderColor: C.inputBorder }}
                />
                {touched.company && !company.trim() && (
                  <p className="font-urbanist text-xs m-0" style={{ color: '#f59e0b' }}>Required</p>
                )}
              </div>
            </div>

            {/* Experience dropdown */}
            <div className="flex flex-col gap-1.5 mb-4">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Experience</label>
              <div className="relative">
                <select
                  value={selectedExp}
                  onChange={e => setSelectedExp(e.target.value as ExperienceBand | '')}
                  onBlur={() => markTouched('experience')}
                  className="w-full h-[52px] appearance-none rounded-xl border px-4 pr-10 font-urbanist text-[16px] outline-none transition-colors cursor-pointer"
                  style={{
                    background: C.inputBg,
                    borderColor: C.inputBorder,
                    color: selectedExp ? '#fff' : C.placeholder,
                  }}
                >
                  <option value="" style={{ background: '#1c1c1e', color: C.placeholder }}>Select</option>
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
              {touched.experience && selectedExp === '' && (
                <p className="font-urbanist text-xs m-0" style={{ color: '#f59e0b' }}>Required</p>
              )}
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
                    {suggestions.filter(s => !skills.some((sk) => sk.label === s.label)).map((s, i) => (
                      <button
                        key={s.key}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          addSkill(s.label, 'catalog');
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
                      key={skill.label}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-lg border text-sm font-outfit font-medium text-white"
                      style={
                        skill.source === 'manual'
                          ? { background: 'rgba(11,155,193,0.12)', borderColor: 'rgba(11,155,193,0.4)' }
                          : { background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.14)' }
                      }
                    >
                      {skill.label}
                      <button
                        type="button"
                        onClick={() => removeSkill(skill.label)}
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
              disabled={isSubmitting || missingRequiredFields}
              className="w-full h-[50px] xl:h-[54px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 bg-auth-btn"
            >
              {isSubmitting ? 'Saving…' : 'Proceed'}
            </button>

    </div>
  );
}
