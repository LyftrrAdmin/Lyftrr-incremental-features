"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { OAuthProviderList } from "./OAuthProviderList";
import { encodePlanInState } from "../../lib/plan-selection";
import type { PlanTier } from "@lyftrr/types";

function generateNonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const C = {
  subtitle: "#A9A5A5",
  tos:      "#A9A5A5",
  link:     "#898989",
} as const;

export function RegisterPanel() {
  const searchParams = useSearchParams();
  const planTier = searchParams.get("plan") as PlanTier | null;

  const encodedState = useMemo(() => {
    const nonce = generateNonce();
    if (planTier) {
      sessionStorage.setItem("lyftrr_plan", planTier);
      return encodePlanInState(nonce, planTier);
    }
    return nonce;
  }, [planTier]);

  return (
    <div className="flex flex-col flex-1 px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[87px]">

      {/* Logo */}
      <img src="/logo.svg" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      {/* Content — consistent top anchor so heading stays at the same position across all auth pages */}
      <div className="flex flex-col flex-1 pt-14 xl:pt-[72px] 2xl:pt-20">

        {/* Heading */}
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-3">
          Register with Lyftrr
        </h1>

        {/* Subtitle */}
        <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-8 xl:mb-10" style={{ color: C.subtitle }}>
          Create your account in a few simple steps
        </p>

        {/* OAuth buttons */}
        <OAuthProviderList encodedState={encodedState} variant="register" />

        {/* Terms of Service */}
        <p className="font-urbanist text-sm text-center mt-5 mb-0 leading-relaxed" style={{ color: C.tos }}>
          By continuing, you agree to our{" "}
          <a href="/terms" className="text-brand-green no-underline hover:underline">Terms of Service</a>
          {" "}and{" "}
          <a href="/privacy" className="text-brand-green no-underline hover:underline">Privacy Policy</a>
        </p>

      </div>

      {/* Sign in link — pinned to bottom, outside justify-center so it doesn't steal centering space */}
      <p className="text-center font-outfit font-normal text-sm" style={{ color: C.link }}>
        Already have an account?{" "}
        <a href="/auth" className="brand-gradient-text font-semibold no-underline">
          Sign In
        </a>
      </p>
    </div>
  );
}
