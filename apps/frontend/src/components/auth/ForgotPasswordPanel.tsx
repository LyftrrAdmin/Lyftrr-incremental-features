"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSignIn } from "@/lib/clerk-react";
import { getPostAuthRedirectForUser } from "@/lib/auth-redirect";
import { EyeIcon, EyeOffIcon } from "./icons";
import { SubmitButton } from "./SubmitButton";
import { passwordMaskStyle } from "./password-mask-style";
import { EMAIL_REGEX } from "./email-validation";

type Step = "request" | "reset";

const C = {
  subtitle:    "#A9A5A5",
  link:        "#898989",
  inputBg:     "#354749",
  placeholder: "#93A9A2",
  btnBg:       "#064655",
} as const;

export function ForgotPasswordPanel() {
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const router = useRouter();
  const { signIn, isLoaded, setActive } = useSignIn();

  async function handleRequestCode() {
    if (!isLoaded || !signIn) return;
    if (!email) {
      setError("Please enter your email address.");
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    setIsSubmitting(true);
    setError("");
    try {
      await signIn.create({ identifier: email, strategy: "reset_password_email_code" });
      setStep("reset");
    } catch (err: unknown) {
      const clerkErr = err as { errors?: { code: string }[] };
      const code = clerkErr?.errors?.[0]?.code;
      if (code === "form_identifier_not_found") {
        // Deliberately do NOT reveal whether the account exists (account
        // enumeration) — advance to the code step exactly as on success.
        // If the email has no account, no code was actually sent, so any
        // code entered on the next step will fail with "Invalid code".
        setStep("reset");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const isResetReady = code.length > 0 && password.length >= 8 && password === confirmPassword;

  async function handleResetPassword() {
    if (!isResetReady || !isLoaded || !signIn) return;
    setIsSubmitting(true);
    setError("");
    try {
      const attempt = await signIn.attemptFirstFactor({ strategy: "reset_password_email_code", code });
      if (attempt.status === "needs_new_password") {
        const result = await signIn.resetPassword({ password });
        if (result.status === "complete" && setActive) {
          await setActive({ session: result.createdSessionId });
          // Route based on the now-active session's real role/onboarding status
          // instead of a hardcoded URL — see AuthPanel.tsx's identical pattern.
          // Without this, a password reset landed everyone on the Riser dashboard
          // regardless of role.
          router.push(getPostAuthRedirectForUser());
          return;
        }
      }
      setError("Something went wrong. Please try again.");
    } catch (err: unknown) {
      const clerkErr = err as { errors?: { code: string }[] };
      const errCode = clerkErr?.errors?.[0]?.code;
      if (errCode === "form_code_incorrect") {
        setError("Invalid code");
      } else if (errCode === "form_password_pwned" || errCode === "form_password_not_strong_enough" || errCode === "form_password_length_too_short") {
        setError("Please choose a stronger password");
      } else if (errCode === "too_many_requests" || errCode === "verification_failed") {
        setError("Too many attempts! Try again in 1 minute");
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
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      <div className="flex flex-col flex-1 pt-14 xl:pt-[72px] 2xl:pt-20">

        {/* Heading */}
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-3">
          Forgot password
        </h1>

        {/* Subtitle */}
        <p className="font-urbanist font-normal text-lg xl:text-xl leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>
          {step === "request" ? (
            "Enter your email and we'll send you a reset code"
          ) : (
            <>
              Enter the code sent to{" "}
              <span className="text-brand-green font-medium">{email}</span>
              {" "}and choose a new password
            </>
          )}
        </p>

        {step === "request" ? (
          <div className="flex flex-col gap-2.5 mb-4">
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(""); }}
              className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
              style={{ background: C.inputBg }}
            />
            {error && <p className="font-outfit text-xs text-red-500 m-0">{error}</p>}
            <SubmitButton
              onClick={handleRequestCode}
              disabled={isSubmitting || !isLoaded}
              loading={isSubmitting}
              label="Send reset code"
              loadingLabel="Sending…"
              className="mt-2"
              style={{ background: (!email || isSubmitting) ? `${C.btnBg}66` : C.btnBg }}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 mb-4">
            <input
              type="text"
              inputMode="numeric"
              placeholder="6-digit code"
              value={code}
              onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
              className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
              style={{ background: C.inputBg }}
            />
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="New password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(""); }}
                className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] pr-12 font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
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
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
              className={`w-full h-[52px] xl:h-[58px] backdrop-blur-sm rounded-xl border px-[18px] font-urbanist font-normal text-[16px] text-white outline-none ${error ? "border-red-500" : "border-transparent"}`}
              style={{ background: C.inputBg, ...passwordMaskStyle(!showPassword, confirmPassword.length > 0) }}
            />
            {error && <p className="font-outfit text-xs text-red-500 m-0">{error}</p>}
            {!error && confirmPassword.length > 0 && password !== confirmPassword && (
              <p className="font-outfit text-xs text-red-500 m-0">Passwords don&apos;t match</p>
            )}
            <SubmitButton
              onClick={handleResetPassword}
              disabled={!isResetReady || isSubmitting || !isLoaded}
              loading={isSubmitting}
              label="Reset password"
              loadingLabel="Resetting…"
              className="mt-2"
              style={{ background: (!isResetReady || isSubmitting) ? `${C.btnBg}66` : C.btnBg }}
            />
          </div>
        )}

      </div>

      {/* Back to sign in — pinned to bottom, matching other auth pages */}
      <p className="text-center font-outfit font-normal text-sm mt-6 xl:mt-8" style={{ color: C.link }}>
        Remembered your password?{" "}
        <a href="/auth" className="brand-gradient-text font-semibold no-underline">
          Sign In
        </a>
      </p>
    </div>
  );
}
