"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { config } from "@/config";
import type { OAuthProvider } from "@lyftrr/types";

function LinkCompleteContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { getToken, isLoaded } = useAuth();
  const [error, setError] = useState<string | null>(null);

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
          return;
        }

        router.replace("/home");
      } catch {
        setError("Something went wrong. Please try again.");
      }
    }

    confirm();
  }, [isLoaded, state, provider, getToken, router]);

  if (error) {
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
