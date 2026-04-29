"use client";

import { useState } from "react";
// eslint-disable-next-line no-restricted-imports
import { useSignIn } from "@clerk/nextjs/legacy";
import { PRICING_TIERS } from "../../config/pricing";
import { encodePlanInState } from "../../lib/plan-selection";
import { AnimateIn } from "../ui/AnimateIn";
import type { PlanTier } from "@lyftrr/types";

function generateNonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function PricingSection() {
  const [isAnnual, setIsAnnual] = useState(false);
  const { signIn, isLoaded } = useSignIn();

  async function handleCta(tierId: string) {
    if (!isLoaded || !signIn) return;
    const nonce = generateNonce();
    const tier = tierId === "discover" ? null : (tierId as PlanTier);
    const state = tier ? encodePlanInState(nonce, tier) : nonce;
    const origin = window.location.origin;
    const redirectUrl = `${origin}/sso-callback`;
    const redirectUrlComplete = `${origin}/sso-callback?next=/home&state=${encodeURIComponent(state)}`;
    await signIn.authenticateWithRedirect({
      strategy: "oauth_google",
      redirectUrl,
      redirectUrlComplete,
    });
  }

  return (
    <section id="pricing" className="w-full bg-[var(--color-base)] py-20">
      <div className="mx-auto max-w-6xl px-6">
        {/* Section header */}
        <AnimateIn className="mb-10 text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[var(--color-accent-cyan)]">
            Simple Pricing
          </p>
          <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Pick the plan that fits your ambition.
          </h2>
          <p className="text-sm text-[var(--color-text-secondary)]">
            Start Free. Upgrade when the roadmap is too deep to explore. Annual billing saves up to 50%.
          </p>
        </AnimateIn>

        {/* Billing toggle */}
        <div className="mb-10 flex items-center justify-center gap-4">
          <button
            onClick={() => setIsAnnual(false)}
            className={[
              "text-sm font-semibold transition-colors",
              !isAnnual ? "text-white" : "text-[var(--color-text-muted)] hover:text-white",
            ].join(" ")}
          >
            Monthly
          </button>
          <button
            onClick={() => setIsAnnual(!isAnnual)}
            className={[
              "relative h-6 w-11 overflow-hidden rounded-full transition-colors",
              isAnnual ? "bg-[var(--color-accent-cyan)]" : "bg-[var(--color-elevated)]",
            ].join(" ")}
            role="switch"
            aria-checked={isAnnual}
          >
            <span
              className={[
                "absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200",
                isAnnual ? "translate-x-[22px]" : "translate-x-0.5",
              ].join(" ")}
            />
          </button>
          <button
            onClick={() => setIsAnnual(true)}
            className={[
              "flex items-center gap-2 text-sm font-semibold transition-colors",
              isAnnual ? "text-white" : "text-[var(--color-text-muted)] hover:text-white",
            ].join(" ")}
          >
            Annual
            <span className="rounded-md bg-[var(--color-accent-cyan)]/20 px-2 py-0.5 text-xs font-bold text-[var(--color-accent-cyan)]">
              Save 50%
            </span>
          </button>
        </div>

        {/* Pricing cards */}
        <div className="grid gap-6 sm:grid-cols-3 items-start">
          {PRICING_TIERS.map((tier, i) => {
            const price = isAnnual ? tier.priceAnnual : tier.priceMonthly;
            const monthlyEquiv = isAnnual && tier.priceAnnual ? Math.round(tier.priceAnnual / 12) : price;
            const isFree = price === 0;

            return (
              <AnimateIn key={tier.id} delay={i * 120}>
              <div
                className={[
                  "relative flex flex-col rounded-2xl border p-7 transition-all duration-300 hover:-translate-y-1",
                  tier.isFeatured
                    ? "border-[var(--color-accent-cyan)] bg-[var(--color-card)] shadow-[0_0_40px_rgba(78,205,196,0.15)] hover:shadow-[0_0_56px_rgba(78,205,196,0.25)]"
                    : "border-white/8 bg-[var(--color-card)] hover:border-white/20",
                ].join(" ")}
              >
                {tier.isFeatured && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <span className="rounded-md bg-[var(--color-accent-cyan)] px-3 py-1 text-xs font-bold text-zinc-900">
                      MOST POPULAR
                    </span>
                  </div>
                )}

                {/* Plan name + tagline */}
                <div className="mb-5">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-text-secondary)]">
                    {tier.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-muted)]">
                    {tier.tagline}
                  </p>
                </div>

                {/* Price */}
                <div className="mb-6">
                  {isFree ? (
                    <div>
                      <span className="text-4xl font-extrabold text-white">₹0</span>
                      <span className="ml-2 text-sm text-[var(--color-text-muted)]">/ Forever</span>
                    </div>
                  ) : (
                    <div>
                      {isAnnual && (
                        <p className="mb-1 text-xs text-[var(--color-text-muted)] line-through">
                          ₹{tier.priceMonthly}/mo
                        </p>
                      )}
                      <div className="flex items-end gap-1">
                        <span className="text-4xl font-extrabold text-white">
                          ₹{isAnnual ? monthlyEquiv : price}
                        </span>
                        <span className="mb-1.5 text-sm text-[var(--color-text-muted)]">/month</span>
                      </div>
                      {isAnnual && (
                        <p className="mt-1 text-xs text-[var(--color-accent-cyan)]">
                          Billed ₹{tier.priceAnnual}/year
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Highlights */}
                <ul className="mb-8 flex-1 space-y-3">
                  {tier.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 shrink-0 text-[var(--color-accent-cyan)]">✓</span>
                      <span className="text-[var(--color-text-secondary)]">{h}</span>
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                <button
                  onClick={() => handleCta(tier.id)}
                  className={[
                    "w-full rounded-xl py-3 text-sm font-bold transition-all",
                    tier.ctaVariant === "brand"
                      ? "bg-[var(--color-accent-cyan)] text-zinc-900 hover:opacity-90"
                      : tier.ctaVariant === "gold"
                      ? "bg-[var(--color-accent-gold)] text-zinc-900 hover:opacity-90"
                      : "border border-white/20 bg-transparent text-white hover:bg-white/5",
                  ].join(" ")}
                >
                  {tier.ctaLabel}
                </button>
              </div>
              </AnimateIn>
            );
          })}
        </div>

        <p className="mt-8 text-center text-xs text-[var(--color-text-muted)]">
          All prices in INR · Inclusive of GST · Cancel anytime
        </p>
      </div>
    </section>
  );
}
