"use client";

// eslint-disable-next-line no-restricted-imports
import { useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { getPostAuthRedirect } from "@/lib/auth-redirect";

// Redirect already-authenticated users away from the auth page.
// Runs client-side to keep the auth page as a public Server Component.
export function AuthRedirectGuard() {
  const { isLoaded, isSignedIn, user } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const onboardingComplete = user?.publicMetadata?.onboardingComplete;
    const isAdmin = user?.publicMetadata?.isAdmin;
    const userType = user?.publicMetadata?.userType;
    if (isAdmin !== true && sessionStorage.getItem('lyftrr_pending_plan')) {
      router.replace('/#pricing');
    } else {
      router.replace(getPostAuthRedirect(onboardingComplete, isAdmin, userType));
    }
  }, [isLoaded, isSignedIn, user, router]);

  return null;
}
