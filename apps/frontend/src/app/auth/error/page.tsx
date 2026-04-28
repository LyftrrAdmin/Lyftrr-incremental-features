"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { Suspense } from "react";
import { PlanBadge } from "../../../components/landing/PlanBadge";
import type { OAuthProvider, PlanTier } from "@lyftrr/types";

const PROVIDER_LABELS: Record<string, string> = {
  google: "Google", linkedin: "LinkedIn", apple: "Apple",
};

const REASON_MESSAGES: Record<string, string> = {
  provider_error:  "The sign-in provider returned an error. Please try again.",
  state_mismatch:  "Your session expired or the sign-in was interrupted. Please try again.",
  rate_limited:    "Too many sign-in attempts. Please wait a moment and try again.",
  network_error:   "A network error occurred. Please check your connection and try again.",
  user_cancelled:  "Sign-in was cancelled.",
};

function AuthErrorContent() {
  const params = useSearchParams();
  const router = useRouter();

  const reason = params.get("reason") ?? "provider_error";
  const provider = (params.get("provider") ?? "google") as OAuthProvider;
  const planTier = params.get("plan") as PlanTier | null;

  const message = REASON_MESSAGES[reason] ?? "Something went wrong during sign-in.";

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-6">
        {planTier && (
          <div className="flex justify-center">
            <PlanBadge planTier={planTier} />
          </div>
        )}

        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-2xl">
            ⚠️
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Sign-in failed
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{message}</p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            onClick={() => router.push(`/auth?provider=${provider}`)}
            className="w-full rounded-xl bg-[var(--color-brand)] py-3 text-sm font-semibold text-white hover:opacity-90 transition-all"
          >
            Retry with {PROVIDER_LABELS[provider] ?? "same provider"}
          </button>
          <button
            onClick={() => router.push("/auth")}
            className="w-full rounded-xl border border-zinc-200 bg-white py-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 transition-all dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Choose different provider
          </button>
          <button
            onClick={() => router.push("/")}
            className="text-sm text-zinc-400 hover:text-zinc-600 transition-colors"
          >
            Go back to home
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense>
      <AuthErrorContent />
    </Suspense>
  );
}
