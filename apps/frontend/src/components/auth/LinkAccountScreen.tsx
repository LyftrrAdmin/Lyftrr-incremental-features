"use client";

import type { OAuthProvider } from "@lyftrr/types";

interface LinkAccountScreenProps {
  existingProvider: OAuthProvider;
  pendingProvider: OAuthProvider;
  onLink: () => void;
  onCancel: () => void;
}

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
  google:   "Google",
  linkedin: "LinkedIn",
  apple:    "Apple",
};

export function LinkAccountScreen({
  existingProvider,
  pendingProvider,
  onLink,
  onCancel,
}: LinkAccountScreenProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-2xl">
            🔗
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Account already exists
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            An account with this email already exists under{" "}
            <strong>{PROVIDER_LABELS[existingProvider]}</strong>. You can link
            your <strong>{PROVIDER_LABELS[pendingProvider]}</strong> account to it.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            onClick={onLink}
            className="w-full rounded-xl bg-[var(--color-brand)] py-3 text-sm font-semibold text-white hover:opacity-90 transition-all"
          >
            Link {PROVIDER_LABELS[pendingProvider]} to my account
          </button>
          <button
            onClick={onCancel}
            className="w-full rounded-xl border border-zinc-200 bg-white py-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 transition-all dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Cancel — sign in with {PROVIDER_LABELS[existingProvider]}
          </button>
        </div>
      </div>
    </div>
  );
}
