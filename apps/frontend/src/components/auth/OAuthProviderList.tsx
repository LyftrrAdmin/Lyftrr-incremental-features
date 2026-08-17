"use client";

// Using legacy useSignIn (SignInResource) because the new signIn.sso() in @clerk/nextjs@7.0.12
// sends redirect_callback_url which Clerk's API rejects with 422. Legacy authenticateWithRedirect
// works correctly via the standard /sso-callback pattern.
// eslint-disable-next-line no-restricted-imports
import { useSignIn } from "@clerk/nextjs/legacy";
// eslint-disable-next-line no-restricted-imports
import type { OAuthStrategy } from '@clerk/shared/types';
import type { OAuthProvider } from "@lyftrr/constants";
import { config } from "@/config";

// Clerk v6 renamed LinkedIn OAuth to OIDC — the old oauth_linkedin strategy is rejected.
const CLERK_STRATEGY: Record<OAuthProvider, OAuthStrategy> = {
  google: 'oauth_google',
  linkedin: 'oauth_linkedin_oidc',
  apple: 'oauth_apple',
};
import type { ReactNode } from "react";

interface OAuthProviderListProps {
  encodedState?: string;
  variant?: "full" | "icon-only" | "register";
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 18 18" className="w-5 h-5 shrink-0" xmlns="http://www.w3.org/2000/svg">
      <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" />
      <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="white" xmlns="http://www.w3.org/2000/svg">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="white" xmlns="http://www.w3.org/2000/svg">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

const PROVIDERS: {
  id: OAuthProvider;
  label: string;
  recommended: boolean;
  icon: ReactNode;
  className: string;
  textClass: string;
}[] = [
  {
    id: "google",
    label: "Continue with Google",
    recommended: false,
    icon: <GoogleIcon />,
    className: "bg-white border border-white/20 hover:bg-gray-50",
    textClass: "text-base",
  },
  {
    id: "linkedin",
    label: "Continue with LinkedIn",
    recommended: true,
    icon: <LinkedInIcon />,
    className: "bg-blue-600 hover:bg-blue-700",
    textClass: "text-white",
  },
  {
    id: "apple",
    label: "Continue with Apple",
    recommended: false,
    icon: <AppleIcon />,
    className: "bg-zinc-800 border border-white/10 hover:bg-zinc-700",
    textClass: "text-white",
  },
];

export function OAuthProviderList({ encodedState, variant = "full" }: OAuthProviderListProps) {
  const { signIn, isLoaded } = useSignIn();

  async function handleProvider(provider: OAuthProvider) {
    if (!isLoaded || !signIn) return;

    // sso-callback/page.tsx reads this back on failure so it can route to
    // /auth/error with a real provider instead of a bare, unlabeled redirect
    // to /auth — Clerk's own redirect URLs don't carry the provider through.
    try {
      sessionStorage.setItem('oauth_attempted_provider', provider);
    } catch {
      /* sessionStorage unavailable (e.g. private mode) — error page falls back to a default */
    }

    const origin = window.location.origin;
    const state = encodedState ? `&state=${encodeURIComponent(encodedState)}` : "";
    const redirectUrl = `${origin}/sso-callback`;
    // The `next` param isn't read by anything today — sso-callback/page.tsx computes the
    // real post-auth destination itself via getPostAuthRedirect() once the session is
    // active, rather than trusting any URL-carried value. Kept here, sourced from the same
    // config, so it can't drift into a stale literal again if that ever changes.
    const redirectUrlComplete = `${origin}/sso-callback?next=${encodeURIComponent(config.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL)}${state}`;

    await signIn.authenticateWithRedirect({
      strategy: CLERK_STRATEGY[provider],
      redirectUrl,
      redirectUrlComplete,
    });
  }

  // Register page: unified dark glass buttons, full-width with icon + label
  if (variant === "register") {
    return (
      <div className="flex flex-col gap-3 w-full">
        {PROVIDERS.map(({ id, label, icon }) => (
          <button
            key={id}
            onClick={() => handleProvider(id)}
            disabled={!isLoaded}
            className="relative w-full h-[52px] xl:h-[56px] flex items-center rounded-xl border border-white/10 bg-[rgba(30,38,46,0.7)] font-outfit font-medium text-[16px] text-white transition-opacity disabled:opacity-40 hover:bg-[rgba(40,50,60,0.7)]"
          >
            <span className="absolute left-5">{icon}</span>
            <span className="flex-1 text-center">{label}</span>
          </button>
        ))}
      </div>
    );
  }

  // Figma: 2x1 Focus pills — 94.16×46.39px, border-radius 82.8px, dark glass style
  // box-shadow: inset highlights + inner glow from #F2F2F2
  if (variant === "icon-only") {
    return (
      <div style={{ display: "flex", gap: 29, justifyContent: "center" }}>
        {PROVIDERS.map(({ id, icon }) => (
          <button
            key={id}
            onClick={() => handleProvider(id)}
            disabled={!isLoaded}
            aria-label={`Continue with ${id}`}
            style={{
              width: 94,
              height: 46,
              borderRadius: 83,
              border: "none",
              cursor: isLoaded ? "pointer" : "not-allowed",
              opacity: isLoaded ? 1 : 0.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background:
                "linear-gradient(0deg, rgba(51,51,51,0.45), rgba(51,51,51,0.45)), rgba(153,153,153,0.3)",
              boxShadow:
                "inset 1.9px 1.9px 0px -0.95px #333333, inset -1.9px -1.9px 0px -0.95px #262626, inset 0px 0px 5.7px rgba(255,255,255,0.5), inset 0px 0px 30px rgba(242,242,242,0.15)",
              transition: "opacity 0.2s",
            }}
          >
            {icon}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      {PROVIDERS.map(({ id, label, recommended, icon, className, textClass }) => (
        <div key={id} className="relative">
          {recommended && (
            <span className="absolute -top-2.5 right-3 z-10 rounded-md bg-accent-green px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              Recommended
            </span>
          )}
          <button
            onClick={() => handleProvider(id)}
            disabled={!isLoaded}
            className={[
              "relative w-full rounded-xl px-5 py-3.5 text-sm font-semibold transition-all disabled:opacity-50",
              className,
              textClass,
            ].join(" ")}
          >
            <span className="absolute left-4 top-1/2 -translate-y-1/2">{icon}</span>
            <span>{label}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
