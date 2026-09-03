"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { OAuthProviderList } from "./OAuthProviderList";
import { EyeIcon, EyeOffIcon } from "./icons";
import { SubmitButton } from "./SubmitButton";
import { encodePlanInState } from "../../lib/plan-selection";
import { useSignIn } from "@/lib/clerk-react";
import { getPostAuthRedirectForUser } from "@/lib/auth-redirect";
import { config } from "@/config";
import type { PlanTier } from "@lyftrr/types";
import { passwordMaskStyle } from "./password-mask-style";
import { EMAIL_REGEX } from "./email-validation";

type InputTab = "phone" | "email";

const PLAN_LABELS: Record<string, string> = {
  rise: "Rise",
  accelerate: "Accelerate",
};

function generateNonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Figma design tokens (not as Tailwind tokens to avoid --color-base conflict)
const C = {
  subtitle:    "#A9A5A5",
  tabOff:      "#898989",
  divider:     "#322D43",
  dividerLabel:"#9089AD", // was #605B73 — ~3.1:1 against the auth bg, failed WCAG AA 4.5:1 (D75)
  placeholder: "#93A9A2",
  inputBg:     "#354749",
  btnBg:       "#064655",
} as const;

export function AuthPanel() {
  const [tab, setTab] = useState<InputTab>("email");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const planTier = searchParams.get("plan") as PlanTier | null;
  const { signIn, isLoaded, setActive } = useSignIn();

  const encodedState = useMemo(() => {
    const nonce = generateNonce();
    if (planTier) {
      sessionStorage.setItem("lyftrr_plan", planTier);
      return encodePlanInState(nonce, planTier);
    }
    return nonce;
  }, [planTier]);

  const cleanPhone = phone.replace(/\s/g, "");
  const isPhoneValid = /^\d{10}$/.test(cleanPhone);
  const isPhoneInvalid = cleanPhone.length > 0 && !isPhoneValid;
  const showPhoneError = isPhoneInvalid || !!phoneError;

  function handlePhoneChange(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    setPhone(digits);
    if (phoneError) setPhoneError("");
  }

  function handlePhoneProceed() {
    if (!isPhoneValid) {
      setPhoneError("Please enter a valid phone number");
      return;
    }
    router.push(`/auth/otp?phone=${encodeURIComponent(`+91${cleanPhone}`)}`);
  }

  async function handleEmailProceed() {
    if (!isLoaded || !signIn) return;
    if (!email || !password) {
      setEmailError("Please enter your email and password.");
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      setEmailError("Please enter a valid email address.");
      return;
    }
    setIsEmailSubmitting(true);
    setEmailError("");
    try {
      const result = await signIn.create({ identifier: email, password });
      if (result.status === "complete" && setActive) {
        await setActive({ session: result.createdSessionId });
        // Route directly based on onboarding status instead of always going through
        // the post-sign-in URL — that route's proxy guard makes a live Clerk Backend
        // API call (see proxy.ts) to double-check onboarding status for anyone not yet
        // onboarded, then bounces them back out to /onboarding. Skipping straight
        // there for new users avoids that redundant round trip entirely.
        router.push(getPostAuthRedirectForUser());
        return;
      }
      if (result.status === "needs_second_factor") {
        // Phone-code 2FA falls under the same single feature switch as the rest of
        // phone-based login — with it off, only email_code 2FA is ever attempted,
        // even if Clerk's instance config would otherwise offer phone_code here.
        const factor = result.supportedSecondFactors?.find((f) => f.strategy === "email_code")
          ?? (config.NEXT_PUBLIC_ENABLE_PHONE_LOGIN
            ? result.supportedSecondFactors?.find((f) => f.strategy === "phone_code")
            : undefined);
        if (!factor || (factor.strategy !== "email_code" && factor.strategy !== "phone_code")) {
          setEmailError("Two-factor verification is required but not supported here. Please contact support.");
          return;
        }
        if (factor.strategy === "email_code") {
          await signIn.prepareSecondFactor({ strategy: "email_code", emailAddressId: factor.emailAddressId });
        } else {
          await signIn.prepareSecondFactor({ strategy: "phone_code", phoneNumberId: factor.phoneNumberId });
        }
        router.push(`/auth/verify-2fa?identifier=${encodeURIComponent(factor.safeIdentifier)}&strategy=${factor.strategy}`);
      }
    } catch (err: unknown) {
      const clerkErr = err as { errors?: { code: string }[] };
      const code = clerkErr?.errors?.[0]?.code;
      if (code === "form_password_incorrect" || code === "form_identifier_not_found") {
        setEmailError("Invalid email or password");
      } else if (code === "too_many_requests" || code === "verification_failed") {
        setEmailError("Too many attempts! Try again in 1 minute");
      } else {
        setEmailError("Something went wrong. Please try again.");
      }
    } finally {
      setIsEmailSubmitting(false);
    }
  }

  const isProceedDisabled = tab === "phone" ? isPhoneInvalid : isEmailSubmitting;
  const showRegisterLink = tab === "email" || (tab === "phone" && isPhoneValid);

  return (
    <div className="flex flex-col flex-1 px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[87px]">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      {/* Form — consistent top anchor so heading stays at the same position across all auth pages */}
      <div className="flex flex-col flex-1 pt-14 xl:pt-[72px] 2xl:pt-20">

        {/* Plan banner */}
        {planTier && PLAN_LABELS[planTier] && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[rgba(11,155,193,0.3)] bg-[rgba(11,155,193,0.1)] px-4 py-3 mb-6">
            <span className="size-2 rounded-sm shrink-0 brand-gradient-bg" />
            <p className="font-outfit text-sm text-brand-green m-0">
              Create your account to activate your <strong>{PLAN_LABELS[planTier]}</strong> plan
            </p>
          </div>
        )}

        {/* Heading */}
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-3">
          Login/Sign Up
        </h1>

        {/* Subtitle */}
        <p className="font-urbanist font-normal text-lg xl:text-xl leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>
          {tab === "phone" ? "Enter the details to continue" : "Enter the details to login"}
        </p>

        {/* Tab switcher */}
        <div className="flex gap-6 mb-6 xl:mb-9">
          {(["phone", "email"] as InputTab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              disabled={t === "phone" && !config.NEXT_PUBLIC_ENABLE_PHONE_LOGIN}
              className="flex flex-col gap-[3px] bg-transparent border-none p-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span
                className={tab === t ? "font-outfit font-medium text-[16px] leading-7 brand-gradient-text" : "font-outfit font-light text-[16px] leading-7"}
                style={tab !== t ? { color: C.tabOff } : undefined}
              >
                {t === "phone" ? "Phone" : "Email"}
              </span>
              {tab === t && (
                <span className="w-6 h-[3px] rounded-full brand-gradient-bg block" />
              )}
            </button>
          ))}
        </div>

        {/* Phone input */}
        {tab === "phone" && (
          <div className="mb-4">
            <div className="flex gap-2.5">
              <div
                className={`w-[75px] h-[52px] xl:w-[83px] xl:h-[58px] backdrop-blur-sm rounded-xl border shrink-0 flex items-center justify-center gap-1.5 ${showPhoneError ? "border-red-500" : "border-transparent"}`}
                style={{ background: C.inputBg }}
              >
                <span className="text-[16px]">🇮🇳</span>
                <span className="font-urbanist font-normal text-[16px]" style={{ color: C.placeholder }}>+91</span>
              </div>
              <input
                type="tel"
                placeholder="Phone number"
                value={phone}
                onChange={(e) => handlePhoneChange(e.target.value)}
                className={`flex-1 h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${showPhoneError ? "border-red-500" : "border-transparent"}`}
                style={{ background: C.inputBg }}
              />
            </div>
            {showPhoneError && (
              <p className="font-outfit text-xs text-red-500 mt-1.5 m-0">
                {phoneError || "Please enter a valid phone number"}
              </p>
            )}
          </div>
        )}

        {/* Email + Password inputs */}
        {tab === "email" && (
          <div className="flex flex-col gap-2.5 mb-4">
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setEmailError(""); }}
              className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${emailError ? "border-red-500" : "border-transparent"}`}
              style={{ background: C.inputBg }}
            />
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setEmailError(""); }}
                className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] pr-12 font-urbanist font-normal text-[16px] text-white outline-none ${emailError ? "border-red-500" : "border-transparent"}`}
                style={{ background: C.inputBg, ...passwordMaskStyle(!showPassword, password.length > 0) }}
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
            {emailError && (
              <p className="font-outfit text-xs text-red-500 m-0">{emailError}</p>
            )}
            <div className="flex justify-end">
              <a href="/auth/forgot-password" className="font-outfit text-sm no-underline hover:underline" style={{ color: C.tabOff }}>
                Forgot password?
              </a>
            </div>
          </div>
        )}

        {/* Proceed button */}
        <SubmitButton
          onClick={tab === "phone" ? handlePhoneProceed : handleEmailProceed}
          disabled={isProceedDisabled}
          loading={isEmailSubmitting}
          label="Proceed"
          loadingLabel="Signing in…"
          className="mt-2 mb-6 xl:mb-8"
          style={{ background: isProceedDisabled ? `${C.btnBg}66` : C.btnBg }}
        />

        {/* OR CONTINUE WITH divider */}
        <div className="flex items-center gap-4 mb-6 xl:mb-8">
          <div className="flex-1 h-px" style={{ background: C.divider }} />
          <span
            className="font-urbanist font-bold text-xs leading-[15px] tracking-[1px] uppercase whitespace-nowrap"
            style={{ color: C.dividerLabel }}
          >
            OR continue with
          </span>
          <div className="flex-1 h-px" style={{ background: C.divider }} />
        </div>

        {/* OAuth pills */}
        <OAuthProviderList encodedState={encodedState} variant="icon-only" />

      </div>

      {/* Register link — pinned to bottom, outside content div so it doesn't affect centering */}
      <p className={`text-center font-outfit font-normal text-sm mt-6 xl:mt-8 ${showRegisterLink ? "visible" : "invisible"}`} style={{ color: C.tabOff }}>
        Don&apos;t have an account?{" "}
        <a href="/auth/register" className="brand-gradient-text font-semibold no-underline">
          Register Here
        </a>
      </p>
    </div>
  );
}
