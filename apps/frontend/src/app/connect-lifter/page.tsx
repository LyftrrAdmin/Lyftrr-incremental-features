'use client';

import { useMemo, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { LifterCard, type LifterData } from '@/components/ui/LifterCard';
import Link from 'next/link';

const MOCK_LIFTERS: LifterData[] = [
  {
    id: '1',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/arun-kumar-avatar.png',
  },
  {
    id: '2',
    name: 'Myra Smith',
    role: 'Sr. PM, Google',
    match: 92,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/myra-smith-avatar.png',
  },
  {
    id: '3',
    name: 'Akash Rai',
    role: 'Sr. PM, Google',
    match: 91,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/akash-rai-avatar.png',
  },
];

const PAGE_SIZE = 9;

const EXPERIENCE_OPTIONS = ['0-3 years', '3-8 years', '8-10 years', '10-15 years', '15+ Years'] as const;
const INDUSTRY_OPTIONS = ['Technology', 'Hospitality', 'Healthcare', 'Finance', 'Entertainment'] as const;
const AVAILABILITY_OPTIONS = ['Instant', '1 week', '1 month', '2 months'] as const;

const PRICE_SLIDER_MIN = 100;
const PRICE_SLIDER_MAX = 30100;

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
    <label className="flex w-full cursor-pointer items-center justify-between gap-3 py-1.5">
      <span className="truncate font-outfit text-sm font-light text-dash-filter-label">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span
        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border ${
          checked ? 'border-accent-cyan bg-accent-cyan' : 'border-dash-checkbox-border bg-transparent'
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

export default function ConnectLifterPage() {
  const [activeTab, setActiveTab] = useState<'lifters' | 'risers'>('lifters');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortLowToHigh, setSortLowToHigh] = useState(false);
  const [sortHighToLow, setSortHighToLow] = useState(true);
  const [priceMin, setPriceMin] = useState(100);
  const [priceMax, setPriceMax] = useState(30100);
  const [experience, setExperience] = useState<Record<string, boolean>>({});
  const [industry, setIndustry] = useState<Record<string, boolean>>({});
  const [availability, setAvailability] = useState<Record<string, boolean>>({});

  const gridLifters = useMemo(() => {
    const base = [...MOCK_LIFTERS, ...MOCK_LIFTERS, ...MOCK_LIFTERS];
    const filtered = searchQuery.trim()
      ? base.filter(
          (l) =>
            l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.skills.some((s) => s.toLowerCase().includes(searchQuery.toLowerCase())),
        )
      : base;

    const sorted = [...filtered];
    if (sortHighToLow) sorted.sort((a, b) => b.rating - a.rating);
    else if (sortLowToHigh) sorted.sort((a, b) => a.rating - b.rating);

    return sorted.slice(0, PAGE_SIZE);
  }, [searchQuery, sortHighToLow, sortLowToHigh]);

  const handleSortLowToHigh = (checked: boolean) => {
    setSortLowToHigh(checked);
    if (checked) setSortHighToLow(false);
  };

  const handleSortHighToLow = (checked: boolean) => {
    setSortHighToLow(checked);
    if (checked) setSortLowToHigh(false);
  };

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Connect</h1>
            <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career
            </p>
          </div>
          <nav aria-label="Breadcrumb" className="shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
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
          <div
            className={`brand-gradient-bg pointer-events-none absolute top-1.5 h-[30px] w-[128px] rounded-[10px] transition-[left] duration-300 ease-in-out ${
              activeTab === 'lifters' ? 'left-1.5' : 'left-[137px]'
            }`}
            aria-hidden
          />
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lifters'}
            onClick={() => setActiveTab('lifters')}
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
            onClick={() => setActiveTab('risers')}
            className={`relative z-10 flex-1 font-outfit text-sm font-medium transition-colors ${
              activeTab === 'risers' ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
            }`}
          >
            Risers
          </button>
        </div>

        <div className="mt-6 flex h-[69px] items-center gap-3 rounded-[12px] border border-dash-input-border bg-dash-input-bg px-6">
          <SearchIcon />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search risers or lifters..."
            className="h-full flex-1 border-0 bg-transparent font-outfit text-[16px] text-dash-placeholder outline-none placeholder:text-dash-placeholder focus:ring-0"
          />
        </div>

        <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 rounded-[20px] bg-dash-input-bg p-6 lg:w-[300px]">
            <h2 className="font-urbanist text-xl font-bold text-white">Filters</h2>

            <h3 className="mt-5 font-outfit text-[16px] font-semibold text-white">Sort By Rating</h3>
            <div className="mt-3 flex flex-col">
              <FilterCheckbox label="Low to High" checked={sortLowToHigh} onChange={handleSortLowToHigh} />
              <FilterCheckbox label="High to Low" checked={sortHighToLow} onChange={handleSortHighToLow} />
            </div>

            <div className="my-5">
              <FilterDivider />
            </div>

            <h3 className="font-urbanist text-[16px] font-semibold text-white">Session Price Range</h3>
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
                  key={opt}
                  label={opt}
                  checked={!!experience[opt]}
                  onChange={(checked) => setExperience((prev) => ({ ...prev, [opt]: checked }))}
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
                  checked={!!industry[opt]}
                  onChange={(checked) => setIndustry((prev) => ({ ...prev, [opt]: checked }))}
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
                  key={opt}
                  label={opt}
                  checked={!!availability[opt]}
                  onChange={(checked) => setAvailability((prev) => ({ ...prev, [opt]: checked }))}
                />
              ))}
            </div>

            <button
              type="button"
              className="mt-6 flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
            >
              Apply Filters
            </button>
          </aside>

          <div className="min-w-0 flex-1">
            {activeTab === 'lifters' ? (
              <>
                <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Recommended Lifters</h2>
                <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                  Mentors matched to your career stage, skills and goals
                </p>

                <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  {gridLifters.map((lifter, index) => (
                    <LifterCard
                      key={`${lifter.id}-${index}`}
                      lifter={lifter}
                      viewProfileHref="/lifter-details"
                      bookSessionHref="/settings"
                    />
                  ))}
                </div>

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
                  {[1, 2, 3].map((page) => (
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
                  ))}
                  <span className="px-1 text-dash-tab-inactive-text">…</span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => p + 1)}
                    aria-label="Next page"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-dash-card-border bg-dash-pagination-bg transition-opacity hover:opacity-90"
                  >
                    <PaginationArrowIcon direction="right" />
                  </button>
                </nav>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-[20px] border border-dash-card-border bg-dash-card-bg py-24">
                <p className="font-outfit text-lg font-medium text-auth-text">Risers coming soon</p>
                <p className="mt-2 font-outfit text-sm text-dash-text-quiet">
                  Connect with professionals at a similar career stage.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
