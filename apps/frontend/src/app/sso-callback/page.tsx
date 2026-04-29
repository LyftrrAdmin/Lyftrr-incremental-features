"use client";

// eslint-disable-next-line no-restricted-imports
import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";

// Clerk redirects here after OAuth to complete the token exchange.
// AuthenticateWithRedirectCallback finalises the session, then navigates
// to the URL supplied as redirectUrlComplete when the SSO was initiated.
export default function SsoCallbackPage() {
  return <AuthenticateWithRedirectCallback />;
}
