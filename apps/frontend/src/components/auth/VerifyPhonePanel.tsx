"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/clerk-react";
import { sendPhoneOtp, verifyOtpForRegistration, OtpApiError, formatOtpRateLimitMessage } from "@/lib/phone-otp";
import { SubmitButton } from "./SubmitButton";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

const C = {
  subtitle: "#A9A5A5",
} as const;

// Reached from VerifyEmailPanel, after email verification has already
// completed the sign-up and created a real session — never mid-signUp (see
// msg91-clerk-mobile-otp-auth-spec.md for why: Clerk only creates the User
// once email, the one required field, is verified). Verifies the phone via
// MSG91 and attaches/flips it to verified on the now-real, authenticated user.
export function VerifyPhonePanel() {
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(RESEND_SECONDS);
  const [canResend, setCanResend] = useState(false);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const hasSent = useRef(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const phone = searchParams.get("phone") ?? "";

  const { isLoaded, isSignedIn } = useAuth();

  // No session (landed here directly) or nothing to verify — bounce out.
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) { router.replace("/auth/register"); return; }
    if (!phone) router.replace("/onboarding");
  }, [isLoaded, isSignedIn, phone, router]);

  // Send verification code once on mount — via MSG91, not Clerk's own SMS
  // (see phone-otp.ts's header comment).
  useEffect(() => {
    if (!phone || hasSent.current) return;
    hasSent.current = true;
    sendPhoneOtp(phone).catch((err: unknown) => {
      // Rate limits are the one send failure worth surfacing immediately —
      // silently landing on an OTP screen with no code ever sent otherwise
      // reads as a broken page, not a blocked one. Other failures (network
      // blips) stay silent here; the user finds out via Resend instead.
      if (err instanceof OtpApiError && err.code === "rate_limited") {
        setError(formatOtpRateLimitMessage(err.retryAfterSeconds));
      }
    });
  }, [phone]);

  // Countdown timer
  useEffect(() => {
    if (resendSeconds <= 0) { setCanResend(true); return; }
    const t = setTimeout(() => setResendSeconds(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendSeconds]);

  async function handleResend() {
    if (!canResend || !phone) return;
    setCanResend(false);
    setResendSeconds(RESEND_SECONDS);
    setDigits(Array(CODE_LENGTH).fill(""));
    setError("");
    await sendPhoneOtp(phone).catch((err: unknown) => {
      if (err instanceof OtpApiError && err.code === "rate_limited") {
        setError(formatOtpRateLimitMessage(err.retryAfterSeconds));
      }
    });
    inputRefs.current[0]?.focus();
  }

  function handleChange(index: number, value: string) {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = digit;
    setDigits(next);
    setError("");
    if (digit && index < CODE_LENGTH - 1) inputRefs.current[index + 1]?.focus();
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, CODE_LENGTH);
    const next = Array(CODE_LENGTH).fill("");
    pasted.split("").forEach((ch, i) => { next[i] = ch; });
    setDigits(next);
    inputRefs.current[Math.min(pasted.length, CODE_LENGTH - 1)]?.focus();
  }

  async function handleSubmit() {
    const code = digits.join("");
    if (code.length < CODE_LENGTH || isSubmitting || !phone) return;
    setIsSubmitting(true);
    setError("");
    try {
      await verifyOtpForRegistration(phone, code);
      router.push("/onboarding");
    } catch (err: unknown) {
      if (err instanceof OtpApiError) {
        if (err.code === "invalid_otp") setError("Invalid code");
        else if (err.code === "otp_expired") setError("This code has expired — request a new one");
        else if (err.code === "rate_limited") setError("Too many attempts! Try again in 1 minute");
        else if (err.code === "phone_already_in_use") setError("This phone number is already registered to another account");
        else setError("Something went wrong. Please try again.");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const isFilled = digits.every(d => d !== "");
  const hasError = !!error;
  const isLocked = error.includes("Too many");

  return (
    <div className="flex flex-col flex-1 px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[87px]">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      {/* Content — consistent top anchor so heading stays at the same position across all auth pages */}
      <div className="flex flex-col flex-1 pt-14 xl:pt-[72px] 2xl:pt-20">

        {/* Heading */}
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-3">
          Verify your phone
        </h1>

        {/* Subtitle */}
        <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-8 xl:mb-10" style={{ color: C.subtitle }}>
          Enter the 6 digit code sent on{" "}
          <span className="text-brand-green font-medium">{phone}</span>
        </p>

        {/* OTP digit boxes */}
        <div className="flex gap-3 xl:gap-4 mb-2" onPaste={handlePaste}>
          {digits.map((digit, i) => (
            <input
              key={i}
              ref={el => { inputRefs.current[i] = el; }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={e => handleChange(i, e.target.value)}
              onKeyDown={e => handleKeyDown(i, e)}
              className={`flex-1 min-w-0 h-[64px] xl:h-[72px] rounded-2xl border-2 text-center font-outfit font-semibold text-xl xl:text-2xl text-white outline-none transition-colors ${
                hasError
                  ? "border-accent-red"
                  : "border-transparent focus:border-brand-green"
              }`}
              style={{ background: "#354749" }}
            />
          ))}
        </div>

        {/* Error — always rendered to hold layout space */}
        <p
          className={`font-outfit text-sm text-accent-red text-center mt-2 mb-4 transition-opacity ${hasError ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          aria-live="polite"
        >
          {error || "placeholder"}
        </p>

        {/* Resend */}
        <p className="text-center font-urbanist text-[16px] mb-6" style={{ color: C.subtitle }}>
          Didn&apos;t receive the code?{" "}
          {canResend ? (
            <button
              onClick={handleResend}
              className="text-brand-green font-semibold bg-transparent border-none cursor-pointer p-0 underline-offset-2 hover:underline"
            >
              Resend
            </button>
          ) : (
            <span>You can resend in <span className="text-brand-green">{resendSeconds} secs</span></span>
          )}
        </p>

        {/* Submit button */}
        <SubmitButton
          onClick={handleSubmit}
          disabled={!isFilled || isSubmitting || isLocked || !isLoaded}
          loading={isSubmitting}
          label="Submit"
          loadingLabel="Verifying…"
          className="bg-auth-btn disabled:opacity-40"
        />

      </div>
    </div>
  );
}
