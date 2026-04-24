// FR-002: Pricing tier values must come from config — never hardcoded in markup.
// Note: wireframe (screen-0-landing.png) shows Rise=₹599. CSV is source of truth for business logic;
// UI uses wireframe values until final pricing is confirmed by product.

export interface PricingTier {
  id: 'discover' | 'rise' | 'accelerate';
  name: string;
  priceMonthly: number | null;
  priceAnnual: number | null;
  currency: 'INR';
  tagline: string;
  highlights: string[];
  ctaLabel: string;
  isFeatured: boolean;
  ctaVariant: 'outline' | 'brand' | 'gold';
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'discover',
    name: 'Discover',
    priceMonthly: 0,
    priceAnnual: 0,
    currency: 'INR',
    tagline: 'Get a taste of AI-generated career trajectories. Perfect for testing the waters.',
    highlights: [
      '3–4 trajectory previews',
      'Basic roadmap (stage-level)',
      'Browse verified Lifters',
      'No credit card required',
    ],
    ctaLabel: 'Start Free',
    isFeatured: false,
    ctaVariant: 'outline',
  },
  {
    id: 'rise',
    name: 'Rise',
    priceMonthly: 599,
    priceAnnual: 3588, // 599 × 6 (50% off annual)
    currency: 'INR',
    tagline: 'Everything you need to act on your trajectory with confidence.',
    highlights: [
      'Full trajectory details + ROI',
      'Detailed adaptive roadmap',
      'Refine trajectory (5/month)',
      'Priority Lifter matching',
      '30-day money-back guarantee',
    ],
    ctaLabel: 'Get Rise',
    isFeatured: true,
    ctaVariant: 'brand',
  },
  {
    id: 'accelerate',
    name: 'Accelerate',
    priceMonthly: 999,
    priceAnnual: 5994,
    currency: 'INR',
    tagline: 'For serious career leaps. Unlimited refinements and premium Lifter access.',
    highlights: [
      'Everything in Rise',
      'Unlimited trajectory refinements',
      '2 free Lifter sessions/month',
      'Pulse insights (weekly)',
      '1-on-1 onboarding call',
    ],
    ctaLabel: 'Get Accelerate',
    isFeatured: false,
    ctaVariant: 'gold',
  },
];
