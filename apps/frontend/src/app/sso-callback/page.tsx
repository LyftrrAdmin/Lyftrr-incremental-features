"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useClerk } from "@/lib/clerk-react";
import { getPostAuthRedirectForUser } from "@/lib/auth-redirect";

// Clerk redirects here after OAuth to complete the token exchange. We drive
// handleRedirectCallback() ourselves (instead of the declarative
// <AuthenticateWithRedirectCallback> component, which only supports a static
// fallback URL) via its `customNavigate` hook, so the destination is computed
// from the now-active session's real role/onboarding status through
// getPostAuthRedirect() — the same routing decision every other auth path
// makes. Without this, every OAuth sign-in/up landed on the Riser dashboard
// regardless of role (Lifter and Admin included).
// clerk-captcha div is required for Smart CAPTCHA bot protection during SSO flows.
export default function SsoCallbackPage() {
  const clerk = useClerk();
  const router = useRouter();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    void clerk
      .handleRedirectCallback({}, async (to: string) => {
        router.push(clerk.user ? getPostAuthRedirectForUser(clerk.user) : to);
      })
      .catch((err: unknown) => {
        // Previously this discarded the failure entirely and bounced to a
        // bare /auth with no diagnostic info — /auth/error already exists
        // with reason-specific messaging but was never wired up to this,
        // the actual OAuth failure path (only sign-in-cancel dialogs used it).
        console.error("[sso-callback] OAuth redirect callback failed:", err);

        let provider = "google";
        try {
          provider = sessionStorage.getItem("oauth_attempted_provider") ?? provider;
          sessionStorage.removeItem("oauth_attempted_provider");
        } catch {
          /* sessionStorage unavailable — fall back to default provider label */
        }

        const message = err instanceof Error ? err.message : String(err);
        const reason = /cancel/i.test(message)
          ? "user_cancelled"
          : /network|fetch/i.test(message)
            ? "network_error"
            : "provider_error";

        router.push(`/auth/error?provider=${provider}&reason=${reason}`);
      });
  }, [clerk, router]);

  return <div id="clerk-captcha" />;
}
