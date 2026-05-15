"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { PRICING_TIERS } from "../../config/pricing";
import { AnimateIn } from "../ui/AnimateIn";
import { createSubscription, openSubscriptionCheckout } from "../../lib/razorpay-checkout";

// Maps pricing tier id + billing period to the DB plan slug
function toPlanSlug(tierId: string, isAnnual: boolean): string {
  if (tierId === "discover") return "discover";
  return isAnnual ? `${tierId}-yearly` : `${tierId}-monthly`;
}

export function PricingSection() {
  const [isAnnual, setIsAnnual] = useState(false);
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const router = useRouter();
  const { isSignedIn, user } = useUser();
  const autoTriggered = useRef(false);

  // Auto-trigger checkout when redirected back from auth with a pending plan
  useEffect(() => {
    if (!isSignedIn || !user || autoTriggered.current) return;
    const pendingSlug = sessionStorage.getItem('lyftrr_pending_plan');
    if (!pendingSlug) return;
    autoTriggered.current = true;
    sessionStorage.removeItem('lyftrr_pending_plan');
    const tier = pendingSlug.replace(/-monthly$|-yearly$/, '');
    handleCta(tier, pendingSlug.endsWith('-yearly'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, user]);

  async function handleCta(tierId: string, forceAnnual?: boolean) {
    const billingIsAnnual = forceAnnual ?? isAnnual;
    if (tierId === "discover") {
      router.push("/auth");
      return;
    }

    const planSlug = toPlanSlug(tierId, billingIsAnnual);

    // Not logged in — store full slug for post-auth pickup, redirect with tier only
    if (!isSignedIn) {
      sessionStorage.setItem('lyftrr_pending_plan', planSlug);
      router.push(`/auth?plan=${tierId}`);
      return;
    }

    setLoadingTier(tierId);
    try {
      const { subscriptionId, planDisplayName } = await createSubscription(
        planSlug,
        user.id,
      );

      await openSubscriptionCheckout({
        subscriptionId,
        planDisplayName,
        userName:  user.fullName ?? "",
        userEmail: user.primaryEmailAddress?.emailAddress ?? "",
        onSuccess: () => {
          const onboarded = user?.publicMetadata?.onboardingComplete;
          router.push(onboarded ? "/home?subscribed=true" : "/onboarding?subscribed=true");
        },
        onDismiss: () => setLoadingTier(null),
      });
    } catch (err) {
      console.error("[PricingSection] checkout error", err);
      setLoadingTier(null);
    }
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
            const isLoading = loadingTier === tier.id;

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
                  disabled={isLoading}
                  className={[
                    "w-full rounded-xl py-3 text-sm font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed",
                    tier.ctaVariant === "brand"
                      ? "bg-[var(--color-accent-cyan)] text-zinc-900 hover:opacity-90"
                      : tier.ctaVariant === "gold"
                      ? "bg-[var(--color-accent-gold)] text-zinc-900 hover:opacity-90"
                      : "border border-white/20 bg-transparent text-white hover:bg-white/5",
                  ].join(" ")}
                >
                  {isLoading ? "Processing…" : tier.ctaLabel}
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
