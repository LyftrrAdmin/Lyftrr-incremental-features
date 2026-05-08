"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useMemo } from "react";
// eslint-disable-next-line no-restricted-imports
import { useSignIn } from "@clerk/nextjs/legacy";
// eslint-disable-next-line no-restricted-imports
import type { OAuthStrategy } from "@clerk/shared/types";
import { LinkAccountScreen } from "../../../components/auth/LinkAccountScreen";
import type { OAuthProvider } from "@lyftrr/types";

const CLERK_STRATEGY: Record<OAuthProvider, OAuthStrategy> = {
  google:   "oauth_google",
  linkedin: "oauth_linkedin_oidc",
  apple:    "oauth_apple",
};

function generateNonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function LinkAccountContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { signIn, isLoaded } = useSignIn();

  const existingProvider = (params.get("existing") ?? "google") as OAuthProvider;
  const pendingProvider  = (params.get("pending")  ?? "linkedin") as OAuthProvider;
  const pendingProviderId = params.get("pendingProviderId") ?? "";

  // Encode link intent into state once — stable across renders
  const linkState = useMemo(() => {
    const nonce = generateNonce();
    return `${nonce}:link:${pendingProviderId}`;
  }, [pendingProviderId]);

  async function handleLink() {
    if (!isLoaded || !signIn) return;
    const origin = window.location.origin;
    await signIn.authenticateWithRedirect({
      strategy: CLERK_STRATEGY[existingProvider],
      redirectUrl:         `${origin}/sso-callback`,
      redirectUrlComplete: `${origin}/auth/link-complete?state=${encodeURIComponent(linkState)}&provider=${encodeURIComponent(pendingProvider)}`,
    });
  }

  function handleCancel() {
    router.push("/auth");
  }

  return (
    <LinkAccountScreen
      existingProvider={existingProvider}
      pendingProvider={pendingProvider}
      onLink={handleLink}
      onCancel={handleCancel}
    />
  );
}

export default function LinkAccountPage() {
  return (
    <Suspense>
      <LinkAccountContent />
    </Suspense>
  );
}
