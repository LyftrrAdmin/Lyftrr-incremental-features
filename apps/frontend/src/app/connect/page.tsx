'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

type Tab = 'experts' | 'peers';

type AvailabilityStatus = 'available' | 'upcoming';

interface Expert {
  id: string;
  initials: string;
  name: string;
  title: string;
  company: string;
  match: number;
  tags: string[];
  priceMin: number;
  priceMax: number;
  rating: number;
  starFill?: number;
  reviews: number;
  availability: AvailabilityStatus;
  availabilityLabel: string;
  profileHref?: string;
}

const EXPERTS: Expert[] = [
  {
    id: 'arun',
    initials: 'AK',
    name: 'Arun Kumar',
    title: 'Sr. Product Manager',
    company: 'Google India',
    match: 94,
    tags: ['Data PM', 'A/B Testing', 'SQL'],
    priceMin: 1200,
    priceMax: 2500,
    rating: 4.9,
    reviews: 47,
    availability: 'available',
    availabilityLabel: 'Available this week',
    profileHref: '/lifter/arun-kumar',
  },
  {
    id: 'meera',
    initials: 'MS',
    name: 'Meera Shah',
    title: 'Director of Product',
    company: 'Razorpay',
    match: 89,
    tags: ['Product Strategy', 'Fintech'],
    priceMin: 2000,
    priceMax: 4000,
    rating: 4.7,
    starFill: 4,
    reviews: 31,
    availability: 'available',
    availabilityLabel: 'Available this week',
  },
  {
    id: 'vikram',
    initials: 'VP',
    name: 'Vikram Patel',
    title: 'PM Lead',
    company: 'PhonePe',
    match: 87,
    tags: ['Mobile PM', 'Growth', 'UPI'],
    priceMin: 1500,
    priceMax: 3000,
    rating: 4.8,
    reviews: 52,
    availability: 'upcoming',
    availabilityLabel: 'Next available Friday',
  },
];

const ACTIVE_FILTERS = ['Product Management', '10+ years exp', 'Available this week'];

const FILTER_OPTIONS = {
  industry: ['Technology', 'Finance', 'Healthcare', 'E-commerce'],
  experience: ['5+ years', '10+ years', '15+ years'],
  priceRange: ['Rs 500–2,000', 'Rs 2,000–5,000', 'Rs 5,000+'],
  availability: ['This Week', 'Next Week', 'Anytime'],
  minRating: ['4.0+', '4.5+', '4.8+'],
};

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" aria-hidden>
      <path
        d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z"
        className={filled ? 'fill-accent-gold' : 'fill-none stroke-accent-gold'}
        strokeWidth={filled ? 0 : 1.25}
      />
    </svg>
  );
}

function StarRating({ rating, starFill }: { rating: number; starFill?: number }) {
  const filled =
    starFill ??
    Math.floor(rating) + (rating % 1 >= 0.5 ? 1 : 0);

  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < filled} />
      ))}
    </span>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-text-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none rounded-md border border-white/[0.08] bg-[#232325] px-3 py-2 text-sm text-text-primary outline-none transition-colors focus:border-accent-cyan"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}

function ExpertCard({ expert }: { expert: Expert }) {
  return (
    <article className="relative flex flex-col rounded-card border border-white/[0.06] bg-[#2D2D30] p-5">
      <div className="absolute right-4 top-4">
        <Badge variant="cyan" className="!px-3 !py-1.5">
          {expert.match}% Match
        </Badge>
      </div>

      <div className="mb-3 pr-20">
        <div
          className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-full bg-accent-gold/20 text-sm font-bold text-accent-gold"
          aria-hidden
        >
          {expert.initials}
        </div>
        <p className="text-sm font-semibold text-text-primary">{expert.name}</p>
        <p className="mt-0.5 text-xs text-text-secondary">
          {expert.title} , {expert.company}
        </p>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {expert.tags.map((tag) => (
          <Badge key={tag} variant="cyan" className="!px-3 !py-1">
            {tag}
          </Badge>
        ))}
      </div>

      <p className="mb-2 text-xs font-medium text-text-secondary">
        Rs {expert.priceMin.toLocaleString('en-IN')} – Rs {expert.priceMax.toLocaleString('en-IN')}/session
      </p>

      <div className="mb-2 flex items-center gap-2">
        <StarRating rating={expert.rating} starFill={expert.starFill} />
        <span className="text-xs text-text-secondary">
          {expert.rating} ({expert.reviews} reviews)
        </span>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <span
          className={[
            'h-2 w-2 shrink-0 rounded-full',
            expert.availability === 'available' ? 'bg-accent-green' : 'bg-accent-gold',
          ].join(' ')}
          aria-hidden
        />
        <span
          className={[
            'text-xs',
            expert.availability === 'available' ? 'text-accent-green' : 'text-accent-gold',
          ].join(' ')}
        >
          {expert.availabilityLabel}
        </span>
      </div>

      {expert.profileHref ? (
        <Link
          href={expert.profileHref}
          className="mt-auto inline-flex w-full items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium !bg-accent-cyan !text-base transition-all hover:!opacity-90"
        >
          View Profile
        </Link>
      ) : (
        <Button
          variant="primary"
          size="sm"
          className="mt-auto w-full !bg-accent-cyan !text-base hover:!opacity-90"
        >
          View Profile
        </Button>
      )}
    </article>
  );
}

export default function ConnectPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('experts');
  const [searchQuery, setSearchQuery] = useState('Product Management');
  const [sortBy, setSortBy] = useState('Best Match');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [activeFilters, setActiveFilters] = useState(ACTIVE_FILTERS);
  const [filters, setFilters] = useState({
    industry: 'Technology',
    experience: '10+ years',
    priceRange: 'Rs 500–2,000',
    availability: 'This Week',
    minRating: '4.0+',
  });

  const removeFilter = (filter: string) => {
    setActiveFilters((prev) => prev.filter((f) => f !== filter));
  };

  if (!isLoaded) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to find experts and peers.</p>
      </div>
    );
  }

  return (
    <div className="px-8 py-7">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-text-primary">Connect</h1>
        <p className="mt-1 text-xs text-text-secondary">
          Find experts and peers matched to your career trajectory.
        </p>
      </header>

      <div className="mb-4 flex gap-6 border-b border-white/[0.06] pl-3">
        {(['experts', 'peers'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={[
              'pb-2.5 text-sm font-medium capitalize transition-colors',
              tab === 'peers' ? 'ml-3' : '',
              activeTab === tab
                ? 'relative text-accent-cyan after:absolute after:-bottom-px after:-left-3 after:-right-3 after:h-0.5 after:bg-accent-cyan'
                : 'text-text-secondary hover:text-text-primary',
            ].join(' ')}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="mb-3 flex items-center gap-3">
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by role, skill, or industry…"
          className="flex-1 rounded-lg border border-white/[0.08] bg-[#232325] px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted outline-none transition-colors focus:border-accent-cyan"
        />
        <button
          type="button"
          onClick={() => setFiltersOpen((prev) => !prev)}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-[#232325] px-4 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4" aria-hidden>
            <path strokeLinecap="round" d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          Filters
        </button>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="shrink-0 rounded-lg border border-white/[0.08] bg-[#232325] px-4 py-2.5 text-sm text-text-primary outline-none transition-colors focus:border-accent-cyan"
        >
          <option>Best Match</option>
          <option>Highest Rated</option>
          <option>Lowest Price</option>
          <option>Most Reviews</option>
        </select>
      </div>

      {activeFilters.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {activeFilters.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => removeFilter(filter)}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent-cyan/20 px-2.5 py-1 text-xs font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/30"
            >
              {filter}
              <span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}

      {filtersOpen && (
        <section className="mb-6 rounded-card border border-white/[0.06] bg-[#2D2D30] p-4">
          <div className="grid grid-cols-5 gap-4">
            <FilterSelect
              label="Industry"
              value={filters.industry}
              options={FILTER_OPTIONS.industry}
              onChange={(v) => setFilters((prev) => ({ ...prev, industry: v }))}
            />
            <FilterSelect
              label="Experience"
              value={filters.experience}
              options={FILTER_OPTIONS.experience}
              onChange={(v) => setFilters((prev) => ({ ...prev, experience: v }))}
            />
            <FilterSelect
              label="Price Range"
              value={filters.priceRange}
              options={FILTER_OPTIONS.priceRange}
              onChange={(v) => setFilters((prev) => ({ ...prev, priceRange: v }))}
            />
            <FilterSelect
              label="Availability"
              value={filters.availability}
              options={FILTER_OPTIONS.availability}
              onChange={(v) => setFilters((prev) => ({ ...prev, availability: v }))}
            />
            <FilterSelect
              label="Min. Rating"
              value={filters.minRating}
              options={FILTER_OPTIONS.minRating}
              onChange={(v) => setFilters((prev) => ({ ...prev, minRating: v }))}
            />
          </div>
        </section>
      )}

      {activeTab === 'experts' ? (
        <>
          <div className="grid grid-cols-3 gap-4">
            {EXPERTS.map((expert) => (
              <ExpertCard key={expert.id} expert={expert} />
            ))}
          </div>

          <div className="mt-3 flex items-center justify-center gap-4">
            <p className="text-sm text-text-muted">Showing 3 of 24 matches.</p>
            <button
              type="button"
              className="-ml-2 text-sm font-medium text-accent-cyan transition-colors hover:underline"
            >
              Load More
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-card border border-white/[0.06] bg-[#2D2D30] py-16">
          <p className="text-sm font-medium text-text-primary">Peers coming soon</p>
          <p className="mt-1 text-xs text-text-muted">
            Connect with professionals at a similar career stage.
          </p>
        </div>
      )}
    </div>
  );
}
