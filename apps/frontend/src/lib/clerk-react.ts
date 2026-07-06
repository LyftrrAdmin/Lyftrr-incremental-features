/**
 * Clerk hooks for Next.js client components (T100).
 * Onboarding code imports from here instead of `@clerk/nextjs` directly.
 * Lives under the frontend app so builds are not forced into libs/auth CommonJS.
 */
export { useAuth, useUser, useClerk } from '@clerk/nextjs';
// useSignIn/useSignUp: the non-legacy exports return Clerk's new Future/Signals
// shape ({errors, fetchStatus, signIn}) instead of the classic {isLoaded, signIn,
// setActive} shape this codebase is written against (isLoaded/setActive come back
// undefined). Import from /legacy for the classic resource API — same fix already
// applied in OAuthProviderList.tsx for the same underlying SDK behavior.
export { useSignIn, useSignUp } from '@clerk/nextjs/legacy';
