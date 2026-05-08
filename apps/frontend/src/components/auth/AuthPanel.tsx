"use client";

import { useState, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { OAuthProviderList } from "./OAuthProviderList";
import { encodePlanInState } from "../../lib/plan-selection";
import type { PlanTier } from "@lyftrr/types";

type Tab = "signup" | "signin";

const PLAN_LABELS: Record<string, string> = {
  rise: "Rise",
  accelerate: "Accelerate",
};

function generateNonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function AuthPanel() {
  const [tab, setTab] = useState<Tab>("signup");
  const searchParams = useSearchParams();
  const planTier = searchParams.get("plan") as PlanTier | null;

  const encodedState = useMemo(() => {
    const nonce = generateNonce();
    if (planTier) {
      sessionStorage.setItem("lyftrr_plan", planTier);
      return encodePlanInState(nonce, planTier);
    }
    return nonce;
  }, [planTier]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-[var(--color-card)] px-8 py-16 lg:w-[45%]">
      <div className="w-full max-w-sm">

        {/* Path B — plan banner */}
        {planTier && PLAN_LABELS[planTier] && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-[var(--color-accent-cyan)]/30 bg-[var(--color-accent-cyan)]/10 px-4 py-3">
            <span className="h-2 w-2 shrink-0 rounded-sm bg-[var(--color-accent-cyan)]" />
            <p className="text-sm text-[var(--color-accent-cyan)]">
              Create your account to activate your{" "}
              <span className="font-bold">{PLAN_LABELS[planTier]}</span> plan
            </p>
          </div>
        )}

        <h2 className="mb-6 text-3xl font-bold tracking-tight text-white">Welcome</h2>

        {/* Sign Up / Sign In toggle */}
        <div className="mb-8 flex rounded-xl bg-[var(--color-elevated)] p-1">
          <button
            onClick={() => setTab("signup")}
            className={[
              "flex-1 rounded-lg py-2 text-sm font-semibold transition-all",
              tab === "signup"
                ? "bg-[var(--color-accent-cyan)] text-zinc-900"
                : "text-[var(--color-text-secondary)] hover:text-white",
            ].join(" ")}
          >
            Sign Up
          </button>
          <button
            onClick={() => setTab("signin")}
            className={[
              "flex-1 rounded-lg py-2 text-sm font-semibold transition-all",
              tab === "signin"
                ? "bg-[var(--color-accent-cyan)] text-zinc-900"
                : "text-[var(--color-text-secondary)] hover:text-white",
            ].join(" ")}
          >
            Sign In
          </button>
        </div>

        <OAuthProviderList encodedState={encodedState} />

        <p className="mt-6 text-center text-xs text-[var(--color-text-muted)]">
          By continuing, you agree to the{" "}
          <a href="#" className="underline hover:text-white transition-colors">Terms of Service</a>
          {" "}and{" "}
          <a href="#" className="underline hover:text-white transition-colors">Privacy Policy</a>
        </p>
      </div>
    </div>
  );
}
