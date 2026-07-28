"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/clerk-react";
import { config } from "@/config";
import { RISE_HOME_URL } from "@/lib/auth-redirect";
import type { OAuthProvider } from "@lyftrr/types";

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
  google:   "Google",
  linkedin: "LinkedIn",
  apple:    "Apple",
};

type Phase = "linking" | "linked" | "error";

function LinkCompleteContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { getToken, isLoaded } = useAuth();
  const [phase, setPhase]             = useState<Phase>("linking");
  const [error, setError]             = useState<string | null>(null);
  const [linkedProvider, setLinkedProvider] = useState<OAuthProvider | null>(null);

  const state    = params.get("state")    ?? "";
  const provider = (params.get("provider") ?? "google") as OAuthProvider;

  useEffect(() => {
    if (!isLoaded || !state) return;

    async function confirm() {
      try {
        const token = await getToken();
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/auth/link-confirm`, {
          method: "POST",
          headers: {
            "Content-Type":  "application/json",
            "Authorization": `Bearer ${token}`,
          },
          body: JSON.stringify({ state, provider }),
        });

        if (!res.ok) {
          const data = await res.json() as { error?: string };
          setError(data.error ?? "Failed to link account.");
          setPhase("error");
          return;
        }

        setLinkedProvider(provider);
        setPhase("linked");
      } catch {
        setError("Something went wrong. Please try again.");
        setPhase("error");
      }
    }

    confirm();
  }, [isLoaded, state, provider, getToken]);

  if (phase === "error") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center gap-4">
        <p className="text-sm text-red-400">{error}</p>
        <button
          onClick={() => router.push("/auth")}
          className="text-sm text-[var(--color-accent-cyan)] underline"
        >
          Back to sign in
        </button>
      </div>
    );
  }

  if (phase === "linked" && linkedProvider) {
    const label = PROVIDER_LABELS[linkedProvider] ?? linkedProvider;
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <div className="w-14 h-14 rounded-full bg-emerald-900/40 border border-emerald-500/30 flex items-center justify-center mb-6">
          <svg className="w-7 h-7 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>

        <h1 className="text-2xl font-bold text-white mb-2">Account linked</h1>
        <p className="text-sm text-[var(--color-text-secondary)] mb-1">
          Your <span className="font-semibold text-white">{label}</span> account has been linked successfully.
        </p>
        <p className="text-xs text-zinc-500 mb-8 max-w-xs leading-relaxed">
          In accordance with data protection guidelines, you are notified of this account link.
          You can unlink it at any time from{" "}
          <span className="text-[var(--color-accent-cyan)]">Settings → Linked Accounts</span>.
        </p>

        <button
          onClick={() => router.replace(RISE_HOME_URL)}
          className="px-6 py-2.5 rounded-xl bg-[var(--color-accent-cyan)] text-zinc-900 text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Continue to home
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-16">
      <p className="text-sm text-[var(--color-text-secondary)]">Linking your account…</p>
    </div>
  );
}

export default function LinkCompletePage() {
  return (
    <Suspense>
      <LinkCompleteContent />
    </Suspense>
  );
}
