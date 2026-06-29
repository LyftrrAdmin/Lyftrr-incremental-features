/**
 * Clerk hooks for Next.js client components (T100).
 * Onboarding code imports from here instead of `@clerk/nextjs` directly.
 * Lives under the frontend app so builds are not forced into libs/auth CommonJS.
 */
export { useAuth, useUser, useClerk, useSignIn } from '@clerk/nextjs';
