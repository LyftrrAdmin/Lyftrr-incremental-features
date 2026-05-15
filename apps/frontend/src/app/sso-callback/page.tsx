"use client";

// eslint-disable-next-line no-restricted-imports
import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";

// Clerk redirects here after OAuth to complete the token exchange.
// AuthenticateWithRedirectCallback finalises the session, then navigates
// to the URL supplied as redirectUrlComplete when the SSO was initiated.
// clerk-captcha div is required for Smart CAPTCHA bot protection during SSO flows.
export default function SsoCallbackPage() {
  return (
    <>
      <div id="clerk-captcha" />
      <AuthenticateWithRedirectCallback />
    </>
  );
}
