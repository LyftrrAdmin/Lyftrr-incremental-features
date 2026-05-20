'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { PRICING_TIERS, PricingTier } from '@/config/pricing';

interface LivePlan {
  slug: string;
  price_inr: number;
}

function useLivePricing(): { tiers: PricingTier[]; isPriceLoading: boolean } {
  const [tiers, setTiers] = useState<PricingTier[]>(PRICING_TIERS);
  const [isPriceLoading, setIsPriceLoading] = useState(true);

  useEffect(() => {
    fetch(`${config.NEXT_PUBLIC_API_URL}/api/payments/plans`)
      .then(r => (r.ok ? (r.json() as Promise<{ plans: LivePlan[] }>) : Promise.reject()))
      .then(({ plans }) => {
        const priceMap = new Map(plans.map(p => [p.slug, p]));
        setTiers(
          PRICING_TIERS.map(tier => ({
            ...tier,
            priceMonthly: priceMap.get(`${tier.id}-monthly`)?.price_inr ?? tier.priceMonthly,
            priceAnnual: priceMap.get(`${tier.id}-yearly`)?.price_inr ?? tier.priceAnnual,
          }))
        );
      })
      .catch(() => {})
      .finally(() => setIsPriceLoading(false));
  }, []);

  return { tiers, isPriceLoading };
}

function PricingPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isSignedIn } = useAuth();
  const [isAnnual, setIsAnnual] = useState(false);
  const { tiers, isPriceLoading } = useLivePricing();

  const returnTo = searchParams.get('returnTo') ?? '';

  function handleCta(tierId: string) {
    if (tierId === 'discover') {
      router.push(returnTo || '/rise');
      return;
    }
    const slug = isAnnual ? `${tierId}-yearly` : `${tierId}-monthly`;
    const returnParam = returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : '';
    if (!isSignedIn) {
      router.push(`/sign-in?redirect=/checkout?plan=${slug}${returnParam}`);
      return;
    }
    router.push(`/checkout?plan=${slug}${returnParam}`);
  }

  return (
    <div className="min-h-screen bg-base px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-extrabold text-white mb-2">Choose Your Plan</h1>
          <p className="text-sm text-zinc-400">
            Start free. Upgrade when you&apos;re ready to go deeper on your trajectory.
          </p>
        </div>

        <div className="flex items-center justify-center gap-4 mb-10">
          <button
            onClick={() => setIsAnnual(false)}
            className={[
              'text-sm font-semibold transition-colors',
              !isAnnual ? 'text-white' : 'text-zinc-500 hover:text-white',
            ].join(' ')}
          >
            Monthly
          </button>
          <button
            onClick={() => setIsAnnual(v => !v)}
            className={[
              'relative h-6 w-11 overflow-hidden rounded-full transition-colors',
              isAnnual ? 'bg-accent-cyan' : 'bg-zinc-700',
            ].join(' ')}
            role="switch"
            aria-checked={isAnnual}
          >
            <span
              className={[
                'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200',
                isAnnual ? 'left-[22px]' : 'left-0.5',
              ].join(' ')}
            />
          </button>
          <button
            onClick={() => setIsAnnual(true)}
            className={[
              'flex items-center gap-2 text-sm font-semibold transition-colors',
              isAnnual ? 'text-white' : 'text-zinc-500 hover:text-white',
            ].join(' ')}
          >
            Annual
            <span className="rounded-md bg-accent-cyan/20 px-2 py-0.5 text-xs font-bold text-accent-cyan">
              −20%
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {tiers.map((tier) => {
            const price = isAnnual ? tier.priceAnnual : tier.priceMonthly;
            const monthlyEquiv = isAnnual && tier.priceAnnual ? Math.round(tier.priceAnnual / 12) : price;
            const isFree = tier.id === 'discover';
            const priceReady = !isPriceLoading && price !== null;

            const borderClass =
              tier.id === 'rise'
                ? 'border-accent-cyan shadow-[0_0_32px_rgba(78,205,196,0.12)]'
                : tier.id === 'accelerate'
                ? 'border-amber-400/50'
                : 'border-zinc-800';

            return (
              <div
                key={tier.id}
                className={[
                  'relative flex flex-col bg-zinc-900 border rounded-2xl p-7 transition-all duration-300 hover:-translate-y-0.5',
                  borderClass,
                ].join(' ')}
              >
                {tier.isFeatured && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <span className="rounded-md bg-accent-cyan px-3 py-1 text-xs font-bold text-zinc-900">
                      MOST POPULAR
                    </span>
                  </div>
                )}

                <div className="mb-5">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-400">
                    {tier.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500">{tier.tagline}</p>
                </div>

                <div className="mb-6">
                  {isFree ? (
                    <div>
                      <span className="text-4xl font-extrabold text-white">₹0</span>
                      <span className="ml-2 text-sm text-zinc-500">/ Forever</span>
                    </div>
                  ) : priceReady ? (
                    <div>
                      {isAnnual && (
                        <p className="mb-1 text-xs text-zinc-600 line-through">
                          ₹{tier.priceMonthly}/mo
                        </p>
                      )}
                      <div className="flex items-end gap-1">
                        <span className="text-4xl font-extrabold text-white">
                          ₹{isAnnual ? monthlyEquiv : price}
                        </span>
                        <span className="mb-1.5 text-sm text-zinc-500">/month</span>
                      </div>
                      {isAnnual && (
                        <p className="mt-1 text-xs text-accent-cyan">
                          Billed ₹{tier.priceAnnual}/year
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="h-10 w-28 animate-pulse rounded-lg bg-zinc-700" />
                      <div className="h-3 w-20 animate-pulse rounded bg-zinc-700" />
                    </div>
                  )}
                </div>

                <ul className="mb-8 flex-1 space-y-3">
                  {tier.highlights.map(h => (
                    <li key={h} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 shrink-0 text-accent-cyan">✓</span>
                      <span className="text-zinc-400">{h}</span>
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => handleCta(tier.id)}
                  disabled={!isFree && !priceReady}
                  className={[
                    'w-full rounded-xl py-3 text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                    tier.ctaVariant === 'brand'
                      ? 'bg-accent-cyan text-zinc-900 hover:opacity-90'
                      : tier.ctaVariant === 'gold'
                      ? 'bg-amber-400 text-zinc-900 hover:opacity-90'
                      : 'border border-zinc-700 text-white hover:border-zinc-500',
                  ].join(' ')}
                >
                  {tier.ctaLabel}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col items-center gap-2">
          <p className="text-xs text-zinc-500 flex items-center gap-2">
            <span>↩</span>
            <span>30-day money-back guarantee on all paid plans</span>
          </p>
          <button
            onClick={() => {}}
            className="text-xs text-zinc-600 hover:text-zinc-400 underline underline-offset-2 transition-colors"
          >
            Compare all features in detail
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense>
      <PricingPageInner />
    </Suspense>
  );
}
