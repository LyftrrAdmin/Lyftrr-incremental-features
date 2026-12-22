'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth, useUser } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { LifterCard, type LifterData } from '@/components/ui/LifterCard';
import { RecommendedRiserCard } from '@/components/ui/RecommendedRiserCard';
import { RiserConnectPanel } from '@/components/connections/RiserConnectPanel';
import type { RiserConnectView } from '@/lib/peer-connect';
import { LIFTER_HOME_URL, RISER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import { fetchLifters, type ExperienceBand, type LifterCard as ApiLifterCard } from '@/lib/connect';
import { fetchRecommendedRisers, type RecommendedRiser } from '@/lib/lifter-dashboard-extras';
import { useRiserConnect } from '@/hooks/useRiserConnect';
import { INDUSTRY_OPTIONS, LANGUAGE_OPTIONS } from '@/lib/user-profile';
import { DAYS_OF_WEEK, type DayOfWeek } from '@/lib/lifter-availability';
import { UpgradePrompt } from '@/components/ui/UpgradePrompt';
import { SESSION_VALUE_MIN_INR, SESSION_VALUE_MAX_INR } from '@lyftrr/constants';

// recommended-risers is a capped, non-paginated top-N (max 10) list — no
// search/filter support server-side, so the Risers tab always requests the max.
const RECOMMENDED_RISERS_LIMIT = 10;

const PAGE_SIZE = 9;

// Labels map to the real EXPERIENCE_BANDS enum. Both this and the Industry group
// below are real multi-select checkbox groups — the backend accepts one or more
// values per filter (`?experience=0-2&experience=3-5` or comma-separated).
const EXPERIENCE_OPTIONS: { label: string; value: ExperienceBand }[] = [
  { label: '0–2 years', value: '0-2' },
  { label: '3–5 years', value: '3-5' },
  { label: '6–10 years', value: '6-10' },
  { label: '10–15 years', value: '10-15' },
  { label: '15+ years', value: '15+' },
];

// Filter range matches the platform-wide bounds a Lifter can actually set a
// session price to (libs/constants/src/session-value.ts) — was previously a
// disconnected hardcoded 100-30100 window that didn't reflect real data,
// making most of the slider's upper range permanently unreachable.
const PRICE_SLIDER_MIN = SESSION_VALUE_MIN_INR;
const PRICE_SLIDER_MAX = SESSION_VALUE_MAX_INR;

// Capitalized labels over the real day_of_week enum (availability_windows) —
// same real multi-select shape as Experience/Industry above (backend accepts
// one or more comma-separated/repeated values).
const AVAILABILITY_OPTIONS: { label: string; value: DayOfWeek }[] = DAYS_OF_WEEK.map((day) => ({
  label: day[0]!.toUpperCase() + day.slice(1),
  value: day,
}));

type AppliedFilters = {
  experience?: ExperienceBand[];
  industry?: string[];
  language?: string[];
  availability?: DayOfWeek[];
  priceMin: number;
  priceMax: number;
};

const DEFAULT_FILTERS: AppliedFilters = { priceMin: PRICE_SLIDER_MIN, priceMax: PRICE_SLIDER_MAX };

function toLifterData(l: ApiLifterCard): LifterData {
  return {
    id: l.lifter_id,
    name: l.name,
    role: l.title,
    match: l.match_score ?? undefined,
    bio: l.bio ?? '',
    skills: l.expertise_tags.slice(0, 3),
    rating: l.rating,
    reviews: l.review_count,
    avatar: l.photo_url ?? undefined,
  };
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5 shrink-0 text-dash-placeholder" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="M20 20l-3-3" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3 text-white" aria-hidden>
      <path d="M2 6l2.5 2.5L10 3" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FilterCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-1.5 transition-colors ${
        checked ? 'brand-gradient-bg' : 'bg-transparent'
      }`}
    >
      <span
        className={`truncate font-outfit text-sm ${
          checked ? 'font-semibold text-white' : 'font-light text-dash-filter-label'
        }`}
      >
        {label}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span
        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border-2 ${
          checked ? 'border-white/70 bg-white/25' : 'border-dash-panel-border bg-transparent'
        }`}
      >
        {checked && <CheckIcon />}
      </span>
    </label>
  );
}

function FilterDivider() {
  return <div className="h-px w-full bg-dash-filter-divider" aria-hidden />;
}

function formatSliderPrice(value: number): string {
  if (value >= 1000) {
    const thousands = value / 1000;
    return `₹${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
  }
  return `₹${value}`;
}

function PriceRangeSlider({
  valueMin,
  valueMax,
  onChange,
}: {
  valueMin: number;
  valueMax: number;
  onChange: (min: number, max: number) => void;
}) {
  const minPct = ((valueMin - PRICE_SLIDER_MIN) / (PRICE_SLIDER_MAX - PRICE_SLIDER_MIN)) * 100;
  const maxPct = ((valueMax - PRICE_SLIDER_MIN) / (PRICE_SLIDER_MAX - PRICE_SLIDER_MIN)) * 100;

  return (
    <div className="w-full">
      <div className="relative h-[6px] w-full rounded-[100px] bg-dash-insight-tag-bg">
        <div
          className="absolute h-full rounded-[100px] bg-brand-green"
          style={{ left: `${minPct}%`, width: `${maxPct - minPct}%` }}
        />
        <input
          type="range"
          min={PRICE_SLIDER_MIN}
          max={PRICE_SLIDER_MAX}
          value={valueMin}
          onChange={(e) => onChange(Math.min(Number(e.target.value), valueMax - 100), valueMax)}
          className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-brand-green [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-brand-green"
        />
        <input
          type="range"
          min={PRICE_SLIDER_MIN}
          max={PRICE_SLIDER_MAX}
          value={valueMax}
          onChange={(e) => onChange(valueMin, Math.max(Number(e.target.value), valueMin + 100))}
          className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-brand-green [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-brand-green"
        />
      </div>
      <div className="mt-3 flex items-center justify-between font-urbanist text-sm font-medium text-dash-filter-label">
        <span>{formatSliderPrice(valueMin)}</span>
        <span>{valueMax >= PRICE_SLIDER_MAX ? `${formatSliderPrice(valueMax)}+` : formatSliderPrice(valueMax)}</span>
      </div>
    </div>
  );
}

function PaginationArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 6 10" fill="none" className={`h-2.5 w-1.5 ${direction === 'left' ? 'rotate-180' : ''}`} aria-hidden>
      <path d="M1 1L5 5L1 9" stroke="#FFFFFF" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Page-number window: all pages when few, else [1 … around current … last]. */
function pageWindow(current: number, totalPages: number): (number | 'gap')[] {
  if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set<number>([1, totalPages, current - 1, current, current + 1].filter((p) => p >= 1 && p <= totalPages));
  const sorted = [...pages].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  for (const [i, p] of sorted.entries()) {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push('gap');
    out.push(p);
  }
  return out;
}

function ConnectLifterContent() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();

  // `category` arrives via URL (e.g. a declined session's "Explore other
  // lifters" link) rather than a filter control on this page, so it's seeded
  // once from the query string and stays active independent of the Apply
  // Filters button below — not folded into `applied`.
  const searchParams = useSearchParams();
  const [category] = useState<string | undefined>(() => searchParams.get('category') ?? undefined);

  // A dual-role (user_type='both') account has no "current role" in Clerk's
  // publicMetadata.userType — it's just the literal string "both", with no
  // notion of which dashboard the viewer was just on. Every role-specific
  // topbar link to this shared page therefore carries ?role= to say which
  // one they meant (LifterTopBar's Connect link sets ?role=lifter); a direct
  // visit/bookmark with no param falls back to today's plain userType check
  // (a 'both' user defaults to Riser, unchanged from before).
  const roleParam = searchParams.get('role');
  const isLifter =
    roleParam === 'lifter' ? true :
    roleParam === 'riser' ? false :
    (user?.publicMetadata?.userType as string | undefined) === 'lifter';

  // `activeTab` is derived at render time rather than corrected after the fact —
  // a Lifter's role can resolve after this component has already rendered once,
  // and a separate effect nudging state a tick later raced with the redirect
  // guard below (both read the same stale value in the same flush). Deriving it
  // means it's already correct in the very render where `isLifter` becomes true.
  // `manualTab` stays null until the viewer explicitly clicks a tab, at which
  // point their choice overrides the derived default for the rest of the visit.
  // ?tab=risers|lifters preselects a tab; with tab=risers, ?view=requests|sent|connected
  // opens that sub-tab (links from notifications and the Feed requests card).
  const tabParam = searchParams.get('tab');
  const [manualTab, setManualTab] = useState<'lifters' | 'risers' | null>(
    tabParam === 'risers' || tabParam === 'lifters' ? tabParam : null,
  );
  // Follow a new ?tab= when navigating to this page while already on it (e.g. a notification click).
  const [seenTabParam, setSeenTabParam] = useState(tabParam);
  if (tabParam !== seenTabParam) {
    setSeenTabParam(tabParam);
    if (tabParam === 'risers' || tabParam === 'lifters') setManualTab(tabParam);
  }
  const activeTab: 'lifters' | 'risers' = manualTab ?? (isLifter ? 'risers' : 'lifters');
  // A Riser on the Risers tab gets peer discovery + their connect requests;
  // the Lifter search box and filters below don't apply to it.
  const riserPeersView = activeTab === 'risers' && !isLifter;
  const viewParam = searchParams.get('view');
  const riserView: RiserConnectView =
    viewParam === 'requests' || viewParam === 'sent' || viewParam === 'connected' ? viewParam : 'discover';

  // The Lifters tab shows Risers' own competitors — a Lifter should never see
  // that content, so the redirect only fires while a Lifter is actually on the
  // Lifters tab, not for the page (and its Risers tab) as a whole.
  useRedirectAwayIfWrongRole(!!(isLoaded && isSignedIn && isLifter && activeTab === 'lifters'), LIFTER_HOME_URL);
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  // Neither checked by default -> the backend's own default, sort=relevance (match
  // score against the Riser's needed skills, not just rating). Checking "High to Low"
  // sends sort=rating, a real server-side sort/paginate, not a client-side reorder.
  const [sortLowToHigh, setSortLowToHigh] = useState(false);
  const [sortHighToLow, setSortHighToLow] = useState(false);

  // Draft filter state — committed to `applied` by the Apply Filters button.
  const [priceMin, setPriceMin] = useState(PRICE_SLIDER_MIN);
  const [priceMax, setPriceMax] = useState(PRICE_SLIDER_MAX);
  const [experience, setExperience] = useState<ExperienceBand[]>([]);
  const [industry, setIndustry] = useState<string[]>([]);
  const [language, setLanguage] = useState<string[]>([]);
  const [availability, setAvailability] = useState<DayOfWeek[]>([]);
  const [applied, setApplied] = useState<AppliedFilters>(DEFAULT_FILTERS);

  const [lifters, setLifters] = useState<LifterData[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planGated, setPlanGated] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
      setCurrentPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || isLifter) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      setPlanGated(false);
      try {
        const res = await fetchLifters(
          {
            page: currentPage,
            limit: PAGE_SIZE,
            q: debouncedQuery || undefined,
            experience: applied.experience,
            industry: applied.industry,
            language: applied.language,
            availability: applied.availability,
            category,
            price_min: applied.priceMin > PRICE_SLIDER_MIN ? applied.priceMin : undefined,
            price_max: applied.priceMax < PRICE_SLIDER_MAX ? applied.priceMax : undefined,
            sort: sortHighToLow ? 'rating_desc' : sortLowToHigh ? 'rating_asc' : 'relevance',
          },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setLifters(res.lifters.map(toLifterData));
        setTotal(res.total);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        if (err instanceof Error && err.message === 'plan_upgrade_required') {
          setPlanGated(true);
        } else {
          setError(
            err instanceof Error && err.message === 'riser_only'
              ? 'Connect is for Risers. Your Lifter home is coming soon.'
              : 'Could not load lifters.',
          );
        }
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isLifter, debouncedQuery, applied, category, currentPage, sortHighToLow, sortLowToHigh]);

  // Risers tab — reverse-direction discovery for a Lifter. The endpoint is
  // capped/non-paginated (max 10, no search/filter), so this fetches once per
  // page visit rather than reacting to any of the Lifters-tab filter state.
  const [risers, setRisers] = useState<RecommendedRiser[]>([]);
  const [risersLoading, setRisersLoading] = useState(false);
  const [risersError, setRisersError] = useState<string | null>(null);
  const { connectionStateFor, handleConnect: handleConnectRiser } = useRiserConnect();

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !isLifter) return;
    const ac = new AbortController();
    void (async () => {
      setRisersLoading(true);
      setRisersError(null);
      try {
        const result = await fetchRecommendedRisers(RECOMMENDED_RISERS_LIMIT, ac.signal);
        if (ac.signal.aborted) return;
        setRisers(result);
      } catch {
        if (ac.signal.aborted) return;
        setRisersError('Could not load recommended Risers.');
      } finally {
        if (!ac.signal.aborted) setRisersLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isLifter]);

  const applyFilters = () => {
    setApplied({
      experience: experience.length > 0 ? experience : undefined,
      industry: industry.length > 0 ? industry : undefined,
      language: language.length > 0 ? language : undefined,
      availability: availability.length > 0 ? availability : undefined,
      priceMin,
      priceMax,
    });
    setCurrentPage(1);
  };

  // Both directions are real server-side sorts now (sort=rating_desc/rating_asc,
  // DRIFT-026) — default/unchecked is sort=relevance. No client-side reorder needed
  // for either checkbox anymore; `lifters` is already in the requested order.
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleSortLowToHigh = (checked: boolean) => {
    setSortLowToHigh(checked);
    if (checked) setSortHighToLow(false);
    setCurrentPage(1);
  };

  const handleSortHighToLow = (checked: boolean) => {
    setSortHighToLow(checked);
    if (checked) setSortLowToHigh(false);
    setCurrentPage(1);
  };

  return (
    <div className="min-h-screen bg-dash-header-bg">
      {isLifter ? <LifterTopBar /> : <DashboardTopBar />}

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Connect</h1>
            <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career
            </p>
          </div>
          <nav aria-label="Breadcrumb" className="shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="hover:opacity-80">
              Home
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <span>Connect</span>
          </nav>
        </div>

        <div
          role="tablist"
          aria-label="Connect tabs"
          className="relative mt-6 inline-flex h-[42px] w-[275px] items-center rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
        >
          {/* Pill width = one flex-1 button (half the padded track), so it always aligns. */}
          <div
            className="brand-gradient-bg pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 w-[calc((100%-0.75rem)/2)] rounded-[10px] transition-transform duration-300 ease-in-out"
            style={{ transform: `translateX(${activeTab === 'lifters' ? 0 : 100}%)` }}
            aria-hidden
          />
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lifters'}
            onClick={() => setManualTab('lifters')}
            className={`relative z-10 flex-1 font-outfit text-sm font-medium transition-colors ${
              activeTab === 'lifters' ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
            }`}
          >
            Lifters
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'risers'}
            onClick={() => setManualTab('risers')}
            className={`relative z-10 flex-1 font-outfit text-sm font-medium transition-colors ${
              activeTab === 'risers' ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
            }`}
          >
            Risers
          </button>
        </div>

        {!riserPeersView && (
        <div className="mt-6 flex h-[69px] items-center gap-3 rounded-[12px] border border-dash-input-border bg-dash-input-bg px-6">
          <SearchIcon />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, role, company or skill..."
            className="h-full flex-1 border-0 bg-transparent font-outfit text-[16px] text-dash-placeholder outline-none placeholder:text-dash-placeholder focus:ring-0"
          />
        </div>
        )}

        <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
          {!riserPeersView && (
          <aside className="w-full shrink-0 rounded-[20px] bg-dash-input-bg p-6 lg:w-[300px]">
            <h2 className="font-urbanist text-xl font-bold text-white">Filters</h2>
            {/* D89: filters that can never return anything (planGated — the
                results area already shows an UpgradePrompt instead of any
                list) must not stay interactive. A single fieldset disables
                every control below natively (checkboxes, both range inputs,
                the Apply button) without threading a prop through each of
                FilterCheckbox/PriceRangeSlider individually; pointer-events
                +opacity give the same guarantee for the custom-styled label
                wrappers a plain `disabled` attribute wouldn't visually gray
                out on its own. */}
            <fieldset
              disabled={planGated}
              className={`m-0 min-w-0 border-0 p-0 ${planGated ? 'pointer-events-none opacity-40' : ''}`}
            >

            <h3 className="mt-5 font-urbanist text-[16px] font-semibold text-white">Session Price Range</h3>
            <div className="mt-4">
              <PriceRangeSlider
                valueMin={priceMin}
                valueMax={priceMax}
                onChange={(min, max) => {
                  setPriceMin(min);
                  setPriceMax(max);
                }}
              />
            </div>

            <div className="my-5">
              <FilterDivider />
            </div>

            <h3 className="font-outfit text-[16px] font-semibold text-white">Experience</h3>
            <div className="mt-3 flex flex-col">
              {EXPERIENCE_OPTIONS.map((opt) => (
                <FilterCheckbox
                  key={opt.value}
                  label={opt.label}
                  checked={experience.includes(opt.value)}
                  onChange={(checked) =>
                    setExperience((prev) =>
                      checked ? [...prev, opt.value] : prev.filter((v) => v !== opt.value),
                    )
                  }
                />
              ))}
            </div>

            <div className="my-5">
              <FilterDivider />
            </div>

            <h3 className="font-urbanist text-[16px] font-semibold text-white">Industry</h3>
            <div className="mt-3 flex flex-col">
              {INDUSTRY_OPTIONS.map((opt) => (
                <FilterCheckbox
                  key={opt}
                  label={opt}
                  checked={industry.includes(opt)}
                  onChange={(checked) =>
                    setIndustry((prev) =>
                      checked ? [...prev, opt] : prev.filter((v) => v !== opt),
                    )
                  }
                />
              ))}
            </div>

            <div className="my-5">
              <FilterDivider />
            </div>

            <h3 className="font-urbanist text-[16px] font-semibold text-white">Language</h3>
            <div className="mt-3 flex flex-col">
              {LANGUAGE_OPTIONS.map((opt) => (
                <FilterCheckbox
                  key={opt}
                  label={opt}
                  checked={language.includes(opt)}
                  onChange={(checked) =>
                    setLanguage((prev) =>
                      checked ? [...prev, opt] : prev.filter((v) => v !== opt),
                    )
                  }
                />
              ))}
            </div>

            <div className="my-5">
              <FilterDivider />
            </div>

            <h3 className="font-urbanist text-[16px] font-semibold text-white">Availability</h3>
            <div className="mt-3 flex flex-col">
              {AVAILABILITY_OPTIONS.map((opt) => (
                <FilterCheckbox
                  key={opt.value}
                  label={opt.label}
                  checked={availability.includes(opt.value)}
                  onChange={(checked) =>
                    setAvailability((prev) =>
                      checked ? [...prev, opt.value] : prev.filter((v) => v !== opt.value),
                    )
                  }
                />
              ))}
            </div>

            <button
              type="button"
              onClick={applyFilters}
              className="mt-6 flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
            >
              Apply Filters
            </button>
            </fieldset>
          </aside>
          )}

          <div className="min-w-0 flex-1">
            {activeTab === 'lifters' ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Browse Lifters</h2>
                    <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                      Search and filter mentors by experience, industry and price
                    </p>
                  </div>
                  <fieldset
                    disabled={planGated}
                    className={`m-0 min-w-0 rounded-[16px] border-0 bg-dash-input-bg px-5 py-4 ${planGated ? 'pointer-events-none opacity-40' : ''}`}
                  >
                    <h3 className="font-outfit text-[13px] font-semibold text-white">Sort By Rating</h3>
                    <div className="mt-2 flex items-center gap-5">
                      <FilterCheckbox label="Low to High" checked={sortLowToHigh} onChange={handleSortLowToHigh} />
                      <FilterCheckbox label="High to Low" checked={sortHighToLow} onChange={handleSortHighToLow} />
                    </div>
                  </fieldset>
                </div>

                {!isLoaded || loading ? (
                  <div className="flex justify-center py-24">
                    <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
                  </div>
                ) : !isSignedIn ? (
                  <div className="flex justify-center py-24">
                    <p className="font-outfit text-sm text-dash-text-quiet">Sign in to browse lifters.</p>
                  </div>
                ) : isLifter ? (
                  // Redirect is already in flight (see the effect above) — this only
                  // ever renders for the brief moment before it completes.
                  <div className="flex justify-center py-24">
                    <p className="font-outfit text-sm text-dash-text-quiet">Redirecting…</p>
                  </div>
                ) : planGated ? (
                  <div className="flex flex-col items-center py-24 text-center">
                    <UpgradePrompt message="Browsing Lifters is a Rise plan feature." />
                  </div>
                ) : error ? (
                  <div className="flex justify-center py-24">
                    <p className="max-w-md text-center font-outfit text-sm text-dash-text-quiet">{error}</p>
                  </div>
                ) : lifters.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-24">
                    <p className="font-outfit text-lg font-medium text-auth-text">No lifters found</p>
                    <p className="mt-2 font-outfit text-sm text-dash-text-quiet">
                      Try adjusting your search or filters.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                      {lifters.map((lifter) => (
                        <LifterCard
                          key={lifter.id}
                          lifter={lifter}
                          viewProfileHref={`/lifter/${lifter.id}`}
                          bookSessionHref={`/book-session?lifter=${lifter.id}`}
                        />
                      ))}
                    </div>

                    {totalPages > 1 && (
                      <nav className="mt-10 flex items-center justify-center gap-2" aria-label="Pagination">
                        <button
                          type="button"
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={currentPage === 1}
                          aria-label="Previous page"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-dash-card-border bg-dash-pagination-bg transition-opacity hover:opacity-90 disabled:opacity-40"
                        >
                          <PaginationArrowIcon direction="left" />
                        </button>
                        {pageWindow(currentPage, totalPages).map((page, i) =>
                          page === 'gap' ? (
                            <span key={`gap-${i}`} className="px-1 text-dash-tab-inactive-text">
                              …
                            </span>
                          ) : (
                            <button
                              key={page}
                              type="button"
                              onClick={() => setCurrentPage(page)}
                              className={`flex h-9 w-9 items-center justify-center rounded-lg font-outfit text-sm font-medium transition-opacity hover:opacity-90 ${
                                currentPage === page
                                  ? 'brand-gradient-bg text-white'
                                  : 'border border-dash-card-border bg-dash-pagination-bg text-dash-tab-inactive-text'
                              }`}
                            >
                              {page}
                            </button>
                          ),
                        )}
                        <button
                          type="button"
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          disabled={currentPage === totalPages}
                          aria-label="Next page"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-dash-card-border bg-dash-pagination-bg transition-opacity hover:opacity-90 disabled:opacity-40"
                        >
                          <PaginationArrowIcon direction="right" />
                        </button>
                      </nav>
                    )}
                  </>
                )}
              </>
            ) : !isLifter ? (
              // Riser viewers: peer discovery (GET /api/peer-connect/peers) plus their
              // incoming/sent requests and connections. Recommended Risers below is
              // the Lifter-facing feed and stays Lifter-only.
              !isLoaded ? (
                <div className="flex justify-center py-24">
                  <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
                </div>
              ) : !isSignedIn ? (
                <div className="flex justify-center py-24">
                  <p className="font-outfit text-sm text-dash-text-quiet">Sign in to connect with Risers.</p>
                </div>
              ) : (
                <>
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Risers</h2>
                      <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                        Connect with professionals at a similar career stage.
                      </p>
                    </div>
                    <Link
                      href="/messages"
                      className="inline-flex h-[40px] items-center justify-center rounded-[10px] border border-dash-input-border px-4 font-outfit text-sm font-medium text-dash-text-body transition-colors hover:border-brand-cyan"
                    >
                      Messages
                    </Link>
                  </div>
                  {/* keyed so a notification click while already here switches to the linked sub-tab */}
                  <RiserConnectPanel key={riserView} initialView={riserView} />
                </>
              )
            ) : (
              <>
                <div>
                  <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Recommended Risers</h2>
                  <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                    Risers whose goals and journey stage match your expertise
                  </p>
                </div>

                {!isLoaded || risersLoading ? (
                  <div className="flex justify-center py-24">
                    <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
                  </div>
                ) : risersError ? (
                  <div className="flex justify-center py-24">
                    <p className="max-w-md text-center font-outfit text-sm text-dash-text-quiet">{risersError}</p>
                  </div>
                ) : risers.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-24">
                    <p className="font-outfit text-lg font-medium text-auth-text">No recommended Risers yet</p>
                    <p className="mt-2 font-outfit text-sm text-dash-text-quiet">
                      Check back soon as more Risers join the platform.
                    </p>
                  </div>
                ) : (
                  <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {risers.map((riser) => (
                      <RecommendedRiserCard
                        key={riser.riser_id}
                        riser={riser}
                        viewProfileHref="/dashboard-lifter/risers"
                        onConnect={() => void handleConnectRiser(riser.riser_id)}
                        connectionState={connectionStateFor(riser)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function ConnectLifterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-dash-header-bg" />}>
      <ConnectLifterContent />
    </Suspense>
  );
}
