"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth, useUser } from '@/lib/clerk-react';
import { planTierPresentation } from "../../config/pricing";
import { usePlanCatalog, type PlanCatalogEntry } from "@/hooks/usePlanCatalog";
import { AnimateIn } from "../ui/AnimateIn";
import { createSubscription, openSubscriptionCheckout, validatePromoCode, waitForSubscriptionActivation } from "../../lib/razorpay-checkout";
import { RISE_HOME_URL } from "../../lib/auth-redirect";

// Maps pricing tier id + billing period to the DB plan slug
function toPlanSlug(tierId: string, isAnnual: boolean): string {
  if (tierId === "discover") return "discover";
  return isAnnual ? `${tierId}-yearly` : `${tierId}-monthly`;
}

// Renders each catalog entry with its presentation copy attached — the
// entries themselves (which tiers exist, at what price, with what
// features) come straight from usePlanCatalog, never a hardcoded list.
function useDisplayTiers() {
  const { entries, isLoading, error, retry } = usePlanCatalog();
  const displayTiers = entries.map((entry) => ({
    ...entry,
    ...planTierPresentation(entry.tier),
  }));
  return { displayTiers, isPriceLoading: isLoading, catalogError: error, retryCatalog: retry };
}

type DisplayTier = PlanCatalogEntry & ReturnType<typeof planTierPresentation>;

function PricingSectionInner() {
  const searchParams = useSearchParams();
  const rawReturnTo = searchParams.get('returnTo') ?? '';
  const returnTo = rawReturnTo.startsWith('/') ? rawReturnTo : '';

  const [isAnnual, setIsAnnual] = useState(false);
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const [activatingSubscriptionId, setActivatingSubscriptionId] = useState<string | null>(null);
  // Set when the initial activation wait times out — payment succeeded on
  // Razorpay's side but the webhook hasn't upgraded users.plan yet. We must
  // never redirect to a "subscribed=true" page without backend-confirmed
  // state (that's exactly how a real user ended up paid-but-shown-Discover),
  // so this keeps the user here with an honest status instead of navigating
  // away on a guess.
  const [activationPending, setActivationPending] = useState<{
    subscriptionId: string;
    returnTo: string;
    onboarded: boolean;
  } | null>(null);
  const [recheckingActivation, setRecheckingActivation] = useState(false);
  const [consentPending, setConsentPending] = useState<{ tierId: string; isAnnual: boolean } | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [promoState, setPromoState] = useState<{ valid: boolean; discountInr: number; label: string } | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);
  const { displayTiers: liveTiers, isPriceLoading, catalogError, retryCatalog } = useDisplayTiers();

  // Real, computed savings — never a hardcoded claim. `null` when no tier
  // actually has both a monthly and yearly plan (D116: PROD once had zero
  // yearly rows provisioned, yet the page still hardcoded "Save 50%" and
  // rendered a toggle whose Annual side did nothing). The toggle itself is
  // hidden below unless this is non-null.
  const yearlyDiscountPct = liveTiers.reduce<number | null>((max, tier) => {
    if (!tier.monthly || !tier.yearly || tier.monthly.price_inr <= 0) return max;
    const monthlyEquivOfYearly = tier.yearly.price_inr / 12;
    const pct = Math.round((1 - monthlyEquivOfYearly / tier.monthly.price_inr) * 100);
    if (pct <= 0) return max;
    return max === null ? pct : Math.max(max, pct);
  }, null);
  const hasAnyYearlyPlan = yearlyDiscountPct !== null;

  function switchBilling(annual: boolean) {
    setIsAnnual(annual);
    // Switching billing period while a modal is open is ambiguous — reset so
    // the user can click the correct plan CTA for the newly selected period.
    setLoadingTier(null);
  }
  const router = useRouter();
  const { isSignedIn, user } = useUser();
  const { getToken } = useAuth();
  const autoTriggered = useRef(false);

  async function handlePromoCheck() {
    if (!promoInput.trim() || !consentPending) return;
    const planSlug = toPlanSlug(consentPending.tierId, consentPending.isAnnual);
    setPromoChecking(true);
    const result = await validatePromoCode(promoInput.trim(), planSlug);
    setPromoChecking(false);
    if (result.valid && result.discountInr !== undefined) {
      setPromoState({ valid: true, discountInr: result.discountInr, label: `–₹${result.discountInr} off` });
    } else {
      setPromoState({ valid: false, discountInr: 0, label: "Invalid or expired code" });
    }
  }

  function handleConsentAccepted() {
    if (!consentPending) return;
    const { tierId, isAnnual: annual } = consentPending;
    const appliedPromo = promoState?.valid ? promoInput.trim().toUpperCase() : undefined;
    setConsentPending(null);
    setPromoInput("");
    setPromoState(null);
    // Pass forceAnnual explicitly so handleCta skips the consent gate
    handleCtaWithPromo(tierId, annual, appliedPromo);
  }

  // Shared by both checkout entry points below. Polls for backend-confirmed
  // activation; only navigates to the success page once that's true. On
  // timeout, surfaces an honest "still confirming" state instead of guessing
  // — never redirect to `?subscribed=true` without confirmed backend state.
  async function confirmActivationThenNavigate(
    subscriptionId: string,
    returnTo: string,
    onboarded: boolean,
  ) {
    setActivatingSubscriptionId(subscriptionId);
    const isActive = await waitForSubscriptionActivation(subscriptionId);
    setActivatingSubscriptionId(null);
    if (isActive) {
      setActivationPending(null);
      router.push(returnTo || (onboarded ? `${RISE_HOME_URL}?subscribed=true` : "/onboarding?subscribed=true"));
    } else {
      setActivationPending({ subscriptionId, returnTo, onboarded });
    }
  }

  async function handleRecheckActivation() {
    if (!activationPending) return;
    setRecheckingActivation(true);
    const { subscriptionId, returnTo, onboarded } = activationPending;
    const isActive = await waitForSubscriptionActivation(subscriptionId, 5_000);
    setRecheckingActivation(false);
    if (isActive) {
      setActivationPending(null);
      router.push(returnTo || (onboarded ? `${RISE_HOME_URL}?subscribed=true` : "/onboarding?subscribed=true"));
    }
    // Still not active — leave the pending notice up, nothing else to do.
  }

  async function handleCtaWithPromo(tierId: string, forceAnnual: boolean, promoCode?: string) {
    if (!isSignedIn || !user) return;
    const planSlug = toPlanSlug(tierId, forceAnnual);
    setLoadingTier(tierId);
    const timeoutId = setTimeout(() => setLoadingTier(null), 5 * 60 * 1000);
    try {
      const sessionToken = await getToken();
      const { subscriptionId, planDisplayName } = await createSubscription(
        planSlug,
        user.id,
        sessionToken ?? undefined,
        promoCode,
      );
      await openSubscriptionCheckout({
        subscriptionId,
        planDisplayName,
        userName:  user.fullName ?? "",
        userEmail: user.primaryEmailAddress?.emailAddress ?? "",
        onSuccess: async () => {
          clearTimeout(timeoutId);
          const onboarded = !!user?.publicMetadata?.onboardingComplete;
          await confirmActivationThenNavigate(subscriptionId, returnTo, onboarded);
        },
        onDismiss: () => {
          clearTimeout(timeoutId);
          setLoadingTier(null);
        },
      });
    } catch (err) {
      clearTimeout(timeoutId);
      console.error("[PricingSection] checkout error", err);
      setLoadingTier(null);
    }
  }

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

    // DPDPA: show consent gate before opening the Razorpay modal.
    // Auto-trigger (post-auth redirect) skips this because consent was already
    // shown in the pre-auth flow (forceAnnual is only set from autoTriggered).
    if (forceAnnual === undefined) {
      setConsentPending({ tierId, isAnnual: billingIsAnnual });
      return;
    }

    setLoadingTier(tierId);

    // Safety timeout: if the Razorpay SDK never fires ondismiss (e.g. route
    // change, HMR, test teardown), reset the button after 5 minutes.
    const timeoutId = setTimeout(() => setLoadingTier(null), 5 * 60 * 1000);

    try {
      const sessionToken = await getToken();
      const { subscriptionId, planDisplayName } = await createSubscription(
        planSlug,
        user.id,
        sessionToken ?? undefined,
      );

      await openSubscriptionCheckout({
        subscriptionId,
        planDisplayName,
        userName:  user.fullName ?? "",
        userEmail: user.primaryEmailAddress?.emailAddress ?? "",
        onSuccess: async () => {
          clearTimeout(timeoutId);
          // Poll until the webhook upgrades users.plan (max 10s) before ever
          // navigating — if it's not confirmed active yet, we show an honest
          // pending state instead of a possibly-false "subscribed" redirect.
          const onboarded = !!user?.publicMetadata?.onboardingComplete;
          await confirmActivationThenNavigate(subscriptionId, returnTo, onboarded);
        },
        onDismiss: () => {
          clearTimeout(timeoutId);
          setLoadingTier(null);
        },
      });
    } catch (err) {
      clearTimeout(timeoutId);
      console.error("[PricingSection] checkout error", err);
      setLoadingTier(null);
    }
  }

  return (
    <section id="pricing" className="w-full bg-[var(--color-dash-header-bg)] py-20">
      <div className="mx-auto max-w-6xl px-6">
        {/* Section header */}
        <AnimateIn className="mb-10 text-center">
          <p className="brand-gradient-text mb-3 text-xs font-bold uppercase tracking-widest">
            Simple Pricing
          </p>
          <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Pick the plan that fits your ambition.
          </h2>
          <p className="text-sm text-[var(--color-dash-text-body)]">
            Start Free. Upgrade when the roadmap is too deep to explore.
            {hasAnyYearlyPlan && ` Annual billing saves up to ${yearlyDiscountPct}%.`}
          </p>
        </AnimateIn>

        {/* Payment captured, activation not yet confirmed — honest pending state,
            never a silent "subscribed" redirect without backend confirmation. */}
        {activationPending && (
          <div className="mx-auto mb-10 max-w-xl rounded-xl border border-[var(--color-dash-tag-gold-text)]/40 bg-[var(--color-dash-tag-gold-bg)] px-6 py-4 text-center">
            <p className="text-sm font-semibold text-white">Payment received — confirming your subscription…</p>
            <p className="mt-1 text-xs text-[var(--color-dash-text-body)]">
              This can take a minute. You don&apos;t need to pay again — we&apos;ll update this automatically once it&apos;s confirmed.
            </p>
            <button
              onClick={handleRecheckActivation}
              disabled={recheckingActivation}
              className="mt-3 rounded-lg border border-white/20 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/5 disabled:opacity-50"
            >
              {recheckingActivation ? "Checking…" : "Check again"}
            </button>
          </div>
        )}

        {/* Billing toggle — hidden entirely when no tier actually has a
            yearly plan provisioned, rather than showing a toggle whose
            Annual side silently does nothing (D116). */}
        {hasAnyYearlyPlan && (
        <div className="mb-10 flex items-center justify-center gap-4">
          <button
            onClick={() => switchBilling(false)}
            className={[
              "text-sm font-semibold transition-colors",
              !isAnnual ? "text-white" : "text-[var(--color-dash-text-dim)] hover:text-white",
            ].join(" ")}
          >
            Monthly
          </button>
          <button
            onClick={() => switchBilling(!isAnnual)}
            className={[
              "relative h-6 w-11 overflow-hidden rounded-full transition-colors",
              isAnnual ? "brand-gradient-bg" : "bg-[var(--color-dash-track-bg)]",
            ].join(" ")}
            role="switch"
            aria-checked={isAnnual}
            aria-label="Toggle between monthly and annual billing"
          >
            <span
              className={[
                "absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200",
                isAnnual ? "translate-x-[22px]" : "translate-x-0.5",
              ].join(" ")}
            />
          </button>
          <button
            onClick={() => switchBilling(true)}
            className={[
              "flex items-center gap-2 text-sm font-semibold transition-colors",
              isAnnual ? "text-white" : "text-[var(--color-dash-text-dim)] hover:text-white",
            ].join(" ")}
          >
            Annual
            <span className="rounded-md bg-[var(--color-dash-tag-teal-bg)] px-2 py-0.5 text-xs font-bold text-[var(--color-dash-tag-teal-text)]">
              Save {yearlyDiscountPct}%
            </span>
          </button>
        </div>
        )}

        {/* Pricing cards — only tiers GET /api/payments/plans actually returned render here */}
        {!isPriceLoading && catalogError && liveTiers.length === 0 ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[var(--color-dash-card-border)] bg-[var(--color-dash-card-bg)] p-8 text-center">
            <p className="mb-4 text-sm text-[var(--color-dash-text-body)]">
              Couldn&apos;t load plans right now.
            </p>
            <button
              onClick={retryCatalog}
              className="rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/5"
            >
              Retry
            </button>
          </div>
        ) : (
        <div
          className={[
            "grid gap-6 items-start",
            liveTiers.length === 1 ? "sm:grid-cols-1" : liveTiers.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3",
          ].join(" ")}
        >
          {liveTiers.map((tier: DisplayTier, i) => {
            // Prefer the selected billing period; fall back to whichever this
            // tier actually has active if the selected one isn't available.
            const activePlan = (isAnnual ? tier.yearly : tier.monthly) ?? tier.monthly ?? tier.yearly;
            const price = activePlan?.price_inr ?? null;
            const monthlyEquiv = isAnnual && tier.yearly ? Math.round(tier.yearly.price_inr / 12) : price;
            const isFree = (tier.monthly?.price_inr ?? tier.yearly?.price_inr ?? 0) === 0;
            const priceReady = !isPriceLoading && price !== null;
            const isLoading = loadingTier === tier.tier;
            const displayName = tier.tier.charAt(0).toUpperCase() + tier.tier.slice(1);

            return (
              <AnimateIn key={tier.tier} delay={i * 120}>
              <div
                className={[
                  "relative flex flex-col rounded-2xl border p-7 transition-all duration-300 hover:-translate-y-1",
                  tier.isFeatured
                    ? "border-[var(--color-brand-cyan)] bg-[var(--color-dash-card-bg)] shadow-[0_0_40px_rgba(11,155,193,0.15)] hover:shadow-[0_0_56px_rgba(11,155,193,0.25)]"
                    : "border-[var(--color-dash-card-border)] bg-[var(--color-dash-card-bg)] hover:border-white/20",
                ].join(" ")}
              >
                {tier.isFeatured && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <span className="brand-gradient-bg rounded-md px-3 py-1 text-xs font-bold text-zinc-900">
                      MOST POPULAR
                    </span>
                  </div>
                )}

                {/* Plan name + tagline */}
                <div className="mb-5">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-[var(--color-dash-text-body)]">
                    {displayName}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-dash-text-dim)]">
                    {tier.tagline}
                  </p>
                </div>

                {/* Price */}
                <div className="mb-6">
                  {isFree ? (
                    <div>
                      <span className="text-4xl font-extrabold text-white">₹0</span>
                      <span className="ml-2 text-sm text-[var(--color-dash-text-dim)]">/ Forever</span>
                    </div>
                  ) : priceReady ? (
                    <div>
                      {isAnnual && tier.yearly && (
                        <p className="mb-1 text-xs text-[var(--color-dash-text-dim)] line-through">
                          ₹{tier.monthly?.price_inr}/mo
                        </p>
                      )}
                      <div className="flex items-end gap-1">
                        <span className="text-4xl font-extrabold text-white">
                          ₹{isAnnual ? monthlyEquiv : price}
                        </span>
                        <span className="mb-1.5 text-sm text-[var(--color-dash-text-dim)]">/month</span>
                      </div>
                      {isAnnual && tier.yearly && (
                        <p className="brand-gradient-text mt-1 text-xs">
                          Billed ₹{tier.yearly.price_inr}/year
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="h-10 w-28 animate-pulse rounded-lg bg-white/10" />
                      <div className="h-3 w-20 animate-pulse rounded bg-white/10" />
                    </div>
                  )}
                </div>

                {/* Features — from the plan row's own `features` column */}
                <ul className="mb-8 flex-1 space-y-3">
                  {tier.features.map((h) => (
                    <li key={h} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 shrink-0 text-[var(--color-brand-cyan)]">✓</span>
                      <span className="text-[var(--color-dash-text-body)]">{h}</span>
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                <button
                  onClick={() => handleCta(tier.tier)}
                  disabled={isLoading || (!isFree && !priceReady)}
                  className={[
                    "w-full rounded-xl py-3 text-sm font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed",
                    tier.ctaVariant === "brand"
                      ? "brand-gradient-bg text-zinc-900 hover:opacity-90"
                      : tier.ctaVariant === "gold"
                      ? "bg-[var(--color-dash-badge-gold)] text-zinc-900 hover:opacity-90"
                      : "border border-white/20 bg-transparent text-white hover:bg-white/5",
                  ].join(" ")}
                >
                  {activatingSubscriptionId
                    ? "Activating…"
                    : isLoading
                    ? "Processing…"
                    : tier.ctaLabel}
                </button>
              </div>
              </AnimateIn>
            );
          })}
        </div>
        )}

        <p className="mt-8 text-center text-xs text-[var(--color-dash-text-dim)]">
          All prices in INR · Inclusive of GST · Cancel anytime
        </p>
      </div>

      {/* DPDPA Consent Modal — shown before the Razorpay checkout opens */}
      {consentPending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--color-dash-card-border)] bg-[var(--color-dash-card-bg)] p-8 shadow-2xl">
            <h3 className="mb-3 text-lg font-bold text-white">Before you continue</h3>
            <p className="mb-5 text-sm leading-relaxed text-[var(--color-dash-text-body)]">
              By proceeding, you agree to LYFTRR&apos;s{" "}
              <a href="#" className="text-[var(--color-brand-cyan)] underline">Terms of Service</a>{" "}
              and{" "}
              <a href="#" className="text-[var(--color-brand-cyan)] underline">Privacy Policy</a>.
              Your personal data will be processed in accordance with India&apos;s{" "}
              <strong className="text-white">Digital Personal Data Protection Act (DPDPA) 2023</strong>.
              You consent to the processing of your data for subscription and platform services.
            </p>
            {/* Promo code input */}
            <div className="mb-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-dash-text-dim)]">
                Promo code (optional)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoState(null); }}
                  placeholder="e.g. LAUNCH20"
                  className="flex-1 rounded-lg border border-[var(--color-dash-input-border)] bg-[var(--color-dash-input-bg)] px-3 py-2 text-sm text-white placeholder:text-[var(--color-dash-placeholder)] focus:border-[var(--color-brand-cyan)] focus:outline-none"
                />
                <button
                  onClick={handlePromoCheck}
                  disabled={promoChecking || !promoInput.trim()}
                  className="rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-white hover:bg-white/5 disabled:opacity-40"
                >
                  {promoChecking ? "…" : "Apply"}
                </button>
              </div>
              {promoState && (
                <p className={`mt-1.5 text-xs font-medium ${promoState.valid ? "text-[var(--color-brand-cyan)]" : "text-[var(--color-dash-badge-red)]"}`}>
                  {promoState.label}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row-reverse">
              <button
                onClick={handleConsentAccepted}
                className="brand-gradient-bg w-full rounded-xl py-3 text-sm font-bold text-zinc-900 hover:opacity-90 sm:w-auto sm:px-6"
              >
                I agree — Continue to payment
              </button>
              <button
                onClick={() => { setConsentPending(null); setPromoInput(""); setPromoState(null); }}
                className="w-full rounded-xl border border-white/20 py-3 text-sm font-semibold text-white hover:bg-white/5 sm:w-auto sm:px-6"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function PricingSection() {
  return (
    <Suspense fallback={null}>
      <PricingSectionInner />
    </Suspense>
  );
}
