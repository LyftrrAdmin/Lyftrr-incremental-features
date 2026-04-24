"use client";

// Using legacy useSignIn (SignInResource) because the new signIn.sso() in @clerk/nextjs@7.0.12
// sends redirect_callback_url which Clerk's API rejects with 422. Legacy authenticateWithRedirect
// works correctly via the standard /sso-callback pattern.
import { useSignIn } from "@clerk/nextjs/legacy";
import type { OAuthProvider } from "@lyftrr/constants";

interface OAuthProviderListProps {
  encodedState?: string;
}

// LinkedIn first per wireframe (screen-1d); it's the recommended provider
const PROVIDERS: { id: OAuthProvider; label: string; recommended: boolean }[] = [
  { id: "linkedin", label: "Continue with LinkedIn", recommended: true },
  { id: "google",   label: "Continue with Google",   recommended: false },
  { id: "apple",    label: "Continue with Apple",    recommended: false },
];

export function OAuthProviderList({ encodedState }: OAuthProviderListProps) {
  const { signIn, isLoaded } = useSignIn();

  async function handleProvider(provider: OAuthProvider) {
    if (!isLoaded || !signIn) return;

    const state = encodedState ? `&state=${encodeURIComponent(encodedState)}` : "";
    // After Clerk processes OAuth at /sso-callback, hand off to our backend for
    // dedup/routing. The backend redirects to /home, /onboarding, etc.
    const redirectUrlComplete = `/sso-callback?next=/home${state}`;

    await signIn.authenticateWithRedirect({
      strategy: `oauth_${provider}` as `oauth_${string}`,
      redirectUrl: "/sso-callback",
      redirectUrlComplete,
    });
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      {PROVIDERS.map(({ id, label, recommended }) => (
        <div key={id} className="relative">
          {recommended && (
            <span className="absolute -top-2.5 right-3 z-10 rounded-full bg-[var(--color-accent-cyan)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#121212]">
              Recommended
            </span>
          )}
          <button
            onClick={() => handleProvider(id)}
            disabled={!isLoaded}
            className={[
              "w-full rounded-xl px-5 py-3.5 text-sm font-semibold transition-all disabled:opacity-50",
              recommended
                ? "border-2 border-[var(--color-accent-cyan)] bg-transparent text-white hover:bg-[var(--color-accent-cyan)]/8"
                : "border border-white/12 bg-[var(--color-elevated)] text-white hover:bg-white/8",
            ].join(" ")}
          >
            {label}
          </button>
        </div>
      ))}
    </div>
  );
}
