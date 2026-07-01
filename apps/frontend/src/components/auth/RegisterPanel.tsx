"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { OAuthProviderList } from "./OAuthProviderList";
import { EyeIcon, EyeOffIcon } from "./icons";
import { SubmitButton } from "./SubmitButton";
import { encodePlanInState } from "../../lib/plan-selection";
import { useSignUp } from "@/lib/clerk-react";
import type { PlanTier } from "@lyftrr/types";

function generateNonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const C = {
  subtitle:    "#A9A5A5",
  tos:         "#A9A5A5",
  link:        "#898989",
  divider:     "#322D43",
  dividerLabel:"#605B73",
  inputBg:     "#354749",
  placeholder: "#93A9A2",
  btnBg:       "#064655",
} as const;

export function RegisterPanel() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const planTier = searchParams.get("plan") as PlanTier | null;
  const { signUp, isLoaded, setActive } = useSignUp();

  const encodedState = useMemo(() => {
    const nonce = generateNonce();
    if (planTier) {
      sessionStorage.setItem("lyftrr_plan", planTier);
      return encodePlanInState(nonce, planTier);
    }
    return nonce;
  }, [planTier]);

  const isReady = !!email && password.length >= 8 && password === confirmPassword;

  async function handleRegister() {
    if (!isReady || !isLoaded || !signUp) return;
    setIsSubmitting(true);
    setError("");
    try {
      const result = await signUp.create({ emailAddress: email, password });
      if (result.status === "complete" && setActive) {
        await setActive({ session: result.createdSessionId });
        router.push("/dashboard");
        return;
      }
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      router.push(`/auth/verify-email?email=${encodeURIComponent(email)}`);
    } catch (err: unknown) {
      const clerkErr = err as { errors?: { code: string }[] };
      const code = clerkErr?.errors?.[0]?.code;
      if (code === "form_identifier_exists") {
        setError("An account with this email already exists");
      } else if (code === "form_password_pwned" || code === "form_password_not_strong_enough" || code === "form_password_length_too_short") {
        setError("Please choose a stronger password");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[87px]">

      {/* Logo */}
      <img src="/logo.svg" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      {/* Required for Clerk's Smart CAPTCHA bot protection during password sign-up */}
      <div id="clerk-captcha" />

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

        {/* Email + Password inputs */}
        <div className="flex flex-col gap-2.5 mb-4">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setError(""); }}
            className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
            style={{ background: C.inputBg }}
          />
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }}
              className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] pr-12 font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
              style={{ background: C.inputBg }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(p => !p)}
              className="absolute right-4 top-1/2 -translate-y-1/2 bg-transparent border-none cursor-pointer p-0 transition-colors"
              style={{ color: C.placeholder }}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          <input
            type={showPassword ? "text" : "password"}
            placeholder="Confirm password"
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
            className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
            style={{ background: C.inputBg }}
          />
          {error && <p className="font-outfit text-xs text-red-500 m-0">{error}</p>}
          {!error && password.length > 0 && password.length < 8 && (
            <p className="font-outfit text-xs m-0" style={{ color: C.link }}>Password must be at least 8 characters</p>
          )}
          {!error && confirmPassword.length > 0 && password !== confirmPassword && (
            <p className="font-outfit text-xs text-red-500 m-0">Passwords don&apos;t match</p>
          )}
        </div>

        <SubmitButton
          onClick={handleRegister}
          disabled={!isReady || isSubmitting || !isLoaded}
          loading={isSubmitting}
          label="Register"
          loadingLabel="Creating account…"
          className="mt-1 mb-6 xl:mb-8"
          style={{ background: (!isReady || isSubmitting) ? `${C.btnBg}66` : C.btnBg }}
        />

        {/* OR CONTINUE WITH divider */}
        <div className="flex items-center gap-4 mb-6 xl:mb-8">
          <div className="flex-1 h-px" style={{ background: C.divider }} />
          <span
            className="font-urbanist font-bold text-[10px] leading-[15px] tracking-[1px] uppercase whitespace-nowrap"
            style={{ color: C.dividerLabel }}
          >
            OR continue with
          </span>
          <div className="flex-1 h-px" style={{ background: C.divider }} />
        </div>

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
