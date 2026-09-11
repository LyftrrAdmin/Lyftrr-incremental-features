'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { SKILLS, LIFTER_EXPERTISE_MIN_AREAS, LIFTER_EXPERTISE_MAX_AREAS } from '@lyftrr/constants';
import { WHO_DO_YOU_HELP_OPTIONS, MENTORING_EXPERIENCE_BANDS, type WhoDoYouHelp, type MentoringExperienceBand } from '@lyftrr/types';
import { config } from '@/config';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { fetchLifterMe } from '@/lib/lifter-me';
import { OnboardingStepBar } from '@/components/onboarding/OnboardingStepBar';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

interface SelectedExpertise { key: string; label: string }

function labelForKey(key: string): string {
  return (SKILLS as Record<string, { label?: string }>)[key]?.label ?? key;
}

const MIN_EXPERTISE = LIFTER_EXPERTISE_MIN_AREAS;
const MAX_EXPERTISE = LIFTER_EXPERTISE_MAX_AREAS;

const INPUT_CLASS =
  'h-[46px] xl:h-[48px] 2xl:h-[56px] rounded-xl bg-auth-input px-4 font-urbanist text-[16px] text-white outline-none border border-transparent focus:border-brand-cyan transition-colors';
const LABEL_CLASS = 'font-outfit font-medium text-sm text-auth-label';

export default function LifterStep2Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const { getToken } = useAuth();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [expertise, setExpertise] = useState<SelectedExpertise[]>(
    ((state.lifterData?.expertise_areas as string[] | undefined) ?? []).map((k) => ({
      key: k,
      label: labelForKey(k),
    })),
  );
  const [whoDoYouHelp, setWhoDoYouHelp] = useState<WhoDoYouHelp[]>(
    (state.lifterData?.who_do_you_help as WhoDoYouHelp[] | undefined) ?? [],
  );
  const [mentoringExp, setMentoringExp] = useState<MentoringExperienceBand | ''>(
    (state.lifterData?.mentoring_years_experience as MentoringExperienceBand | undefined) ?? '',
  );
  const [mentoringExpTouched, setMentoringExpTouched] = useState(false);

  // The wizard's local draft is cleared on a successful submit, so a Lifter
  // returning to fix "changes requested" feedback would otherwise see zero
  // expertise areas. If there's no local draft to resume, pull the last saved
  // expertise/audience/mentoring-experience from the backend.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (!store) return;
    if (store.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    const unsub = store.persist.onFinishHydration(() => setHydrated(true));
    return unsub;
  }, [store]);

  const prefillAttemptedRef = useRef(false);
  useEffect(() => {
    if (!hydrated || prefillAttemptedRef.current) return;
    const draftExpertise = state.lifterData?.expertise_areas;
    if (Array.isArray(draftExpertise) && draftExpertise.length > 0) return;
    prefillAttemptedRef.current = true;
    void (async () => {
      try {
        const me = await fetchLifterMe();
        if (me.expertise_areas.length > 0) {
          setExpertise(me.expertise_areas.map((k) => ({ key: k, label: labelForKey(k) })));
        }
        if (me.who_do_you_help.length > 0) setWhoDoYouHelp(me.who_do_you_help as WhoDoYouHelp[]);
        if (me.mentoring_years_experience) setMentoringExp(me.mentoring_years_experience as MentoringExperienceBand);
      } catch {
        // Best-effort — leave the form blank rather than block editing.
      }
    })();
  }, [hydrated, state.lifterData]);

  // Catalog-backed expertise search (same source as riser skill selection),
  // so selected values are real catalog keys that pass backend validation.
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<{ key: string; label: string }[]>([]);
  const [loadingSkills, setLoadingSkills] = useState(false);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setLoadingSkills(true);
        const token = await getToken();
        if (!token) return;
        const res = await fetch(
          `${config.NEXT_PUBLIC_API_URL}/api/skills/search?q=${encodeURIComponent(trimmed)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { results?: { key: string; label: string }[] };
        setSearchResults(data.results ?? []);
      } catch {
        // ignore — empty results
      } finally {
        setLoadingSkills(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, getToken]);

  function addExpertise(key: string, label: string) {
    setExpertise((prev) => {
      if (prev.find((e) => e.key === key)) return prev;
      if (prev.length >= MAX_EXPERTISE) return prev;
      return [...prev, { key, label }];
    });
    setSearch('');
    setSearchResults([]);
  }

  function removeExpertise(key: string) {
    setExpertise((prev) => prev.filter((e) => e.key !== key));
  }

  function toggleAudience(option: WhoDoYouHelp) {
    setWhoDoYouHelp((prev) => (prev.includes(option) ? prev.filter((o) => o !== option) : [...prev, option]));
  }

  function handleContinue() {
    if (!store || !userId || expertise.length < MIN_EXPERTISE || !mentoringExp) return;
    store.updateLifterData({
      expertise_areas: expertise.map((e) => e.key),
      who_do_you_help: whoDoYouHelp,
      mentoring_years_experience: mentoringExp || undefined,
    } as Parameters<typeof store.updateLifterData>[0]);
    saveDraft(userId, 'lifter', 2, {
      ...store.getState().lifterData,
      _resumeStep: '/onboarding/lifter/step-3',
    }).catch(() => {});
    router.push('/onboarding/lifter/step-3');
  }

  if (!store || !userId) return null;

  const canContinue = expertise.length >= MIN_EXPERTISE && !!mentoringExp;

  return (
    <div className="flex flex-col flex-1 px-6 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-12 2xl:px-[59px] 2xl:py-8">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      <OnboardingStepBar currentStep={3} />

      <div className="flex flex-col flex-1">
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-2">
          Define expertise
        </h1>
        <p className="font-urbanist font-normal text-lg 2xl:text-xl leading-relaxed m-0 mb-4 2xl:mb-7 text-auth-subtitle">
          Choose your areas of expertise
        </p>

        <div className="flex flex-col gap-6">
          {/* Expertise Areas */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className={LABEL_CLASS}>Choose your top {MAX_EXPERTISE} areas of expertise</label>
              <span
                className={`font-outfit text-xs ${expertise.length < MIN_EXPERTISE ? 'text-amber-500' : 'text-brand-green'}`}
              >
                {expertise.length}/{MAX_EXPERTISE} selected
              </span>
            </div>

            {expertise.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {expertise.map((e) => (
                  <button
                    key={e.key}
                    type="button"
                    onClick={() => removeExpertise(e.key)}
                    className="brand-gradient-bg rounded-lg px-3 py-1.5 font-outfit text-sm font-medium text-white flex items-center gap-2"
                  >
                    {e.label}
                    <span aria-hidden>×</span>
                  </button>
                ))}
              </div>
            )}

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expertise areas (e.g. System Design, Team Leadership)…"
              disabled={expertise.length >= MAX_EXPERTISE}
              className={`${INPUT_CLASS} disabled:opacity-40`}
            />
            {(loadingSkills || searchResults.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {loadingSkills ? (
                  <p className="font-urbanist text-xs text-auth-muted">Searching…</p>
                ) : (
                  searchResults
                    .filter((r) => !expertise.find((e) => e.key === r.key))
                    .map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        disabled={expertise.length >= MAX_EXPERTISE}
                        onClick={() => addExpertise(r.key, r.label)}
                        className="rounded-lg border border-auth-border px-3 py-1.5 font-outfit text-sm font-medium text-auth-dim hover:text-white disabled:opacity-30 transition-colors"
                      >
                        {r.label}
                      </button>
                    ))
                )}
              </div>
            )}
            <p className="font-urbanist text-xs text-auth-muted">
              Pick from the LYFTRR skills catalog · Expertise carries 30% weight in Riser matching
            </p>
          </div>

          {/* Who do you help? */}
          <div className="flex flex-col gap-3">
            <label className={LABEL_CLASS}>Who do you help?</label>
            <div className="flex flex-wrap gap-2">
              {WHO_DO_YOU_HELP_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => toggleAudience(option)}
                  className={`rounded-lg border px-3 py-1.5 font-outfit text-sm font-medium transition-colors ${
                    whoDoYouHelp.includes(option)
                      ? 'brand-gradient-bg text-white border-transparent'
                      : 'border-auth-border text-auth-dim hover:text-white'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {/* Years of Mentoring Experience */}
          <div className="flex flex-col gap-1.5">
            <label className={LABEL_CLASS}>Years of Mentoring Experience</label>
            <select
              value={mentoringExp}
              onChange={(e) => setMentoringExp(e.target.value as MentoringExperienceBand)}
              onBlur={() => setMentoringExpTouched(true)}
              className={`${INPUT_CLASS} appearance-none cursor-pointer`}
              style={{ color: mentoringExp ? '#fff' : undefined }}
            >
              <option value="" disabled className="text-auth-placeholder">Select Years of Mentoring Experience</option>
              {MENTORING_EXPERIENCE_BANDS.map((band) => (
                <option key={band} value={band} style={{ background: '#1c1c1e', color: '#fff' }}>{band} years</option>
              ))}
            </select>
            {mentoringExpTouched && !mentoringExp && (
              <p className="font-urbanist text-xs m-0" style={{ color: '#f59e0b' }}>Required</p>
            )}
          </div>
        </div>
      </div>

      {/* Footer — Back + Proceed */}
      <div className="flex items-center justify-between mt-4 2xl:mt-6">
        <button
          type="button"
          onClick={() => router.push('/onboarding/lifter/step-1')}
          className="font-outfit text-sm text-auth-muted hover:text-white transition-colors"
        >
          Back
        </button>
        <button
          type="button"
          onClick={handleContinue}
          disabled={!canContinue}
          className="brand-gradient-bg rounded-xl px-8 py-3 font-outfit text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Proceed
        </button>
      </div>
    </div>
  );
}
