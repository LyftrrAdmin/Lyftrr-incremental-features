"use client";

// eslint-disable-next-line no-restricted-imports
import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";
import { config } from "@/config";

// Clerk redirects here after OAuth to complete the token exchange.
// AuthenticateWithRedirectCallback finalises the session, then navigates
// to the fallback URLs below. New users land on the post-sign-in URL too —
// the proxy intercepts anyone without onboardingComplete and sends them to /onboarding.
// clerk-captcha div is required for Smart CAPTCHA bot protection during SSO flows.
export default function SsoCallbackPage() {
  return (
    <>
      <div id="clerk-captcha" />
      <AuthenticateWithRedirectCallback
        signInFallbackRedirectUrl={config.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL}
        signUpFallbackRedirectUrl={config.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL}
      />
    </>
  );
}
