// Which tiers exist, their prices, and their feature bullets all come from
// GET /api/payments/plans (see hooks/usePlanCatalog.ts) — never hardcoded
// here. This file holds only pure presentation: copy/styling that isn't
// business data and has no home in the DB (tagline, CTA label, "featured"
// styling). A tier with no entry here still renders, using the fallback
// below, so a future new tier is never silently dropped.

export interface PlanTierPresentation {
  tagline: string;
  ctaLabel: string;
  isFeatured: boolean;
  ctaVariant: 'outline' | 'brand' | 'gold';
}

export const PLAN_TIER_PRESENTATION: Record<string, PlanTierPresentation> = {
  discover: {
    tagline: 'Get a taste of AI-generated career trajectories. Perfect for testing the waters.',
    ctaLabel: 'Start Free',
    isFeatured: false,
    ctaVariant: 'outline',
  },
  rise: {
    tagline: 'Everything you need to act on your trajectory with confidence.',
    ctaLabel: 'Get Rise',
    isFeatured: true,
    ctaVariant: 'brand',
  },
  accelerate: {
    tagline: 'For serious career leaps. Unlimited refinements and premium Lifter access.',
    ctaLabel: 'Get Accelerate',
    isFeatured: false,
    ctaVariant: 'gold',
  },
};

export function planTierPresentation(tier: string): PlanTierPresentation {
  return (
    PLAN_TIER_PRESENTATION[tier] ?? {
      tagline: '',
      ctaLabel: `Get ${tier.charAt(0).toUpperCase()}${tier.slice(1)}`,
      isFeatured: false,
      ctaVariant: 'outline',
    }
  );
}
