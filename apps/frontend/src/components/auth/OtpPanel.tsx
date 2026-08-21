"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSignIn } from "@/lib/clerk-react";
import { getPostAuthRedirectForUser } from "@/lib/auth-redirect";
import { SubmitButton } from "./SubmitButton";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

const C = {
  subtitle: "#A9A5A5",
} as const;

export function OtpPanel() {
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(RESEND_SECONDS);
  const [canResend, setCanResend] = useState(false);
  const [factorId, setFactorId] = useState<string>("");

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const hasSent = useRef(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const phone = searchParams.get("phone");
  const email = searchParams.get("email");
  const identifier = phone ?? email ?? "";

  const { signIn, isLoaded, setActive } = useSignIn();

  // Redirect to /auth if landed here directly with no identifier
  useEffect(() => {
    if (!identifier) router.replace("/auth");
  }, [identifier, router]);

  const prepareCode = useCallback(async (si: NonNullable<typeof signIn>) => {
    const strategy = phone ? "phone_code" : "email_code";
    const factor = si.supportedFirstFactors?.find(f => f.strategy === strategy);
    if (!factor) return;

    if (strategy === "phone_code" && "phoneNumberId" in factor) {
      setFactorId(factor.phoneNumberId as string);
      await si.prepareFirstFactor({ strategy: "phone_code", phoneNumberId: factor.phoneNumberId as string });
    } else if (strategy === "email_code" && "emailAddressId" in factor) {
      setFactorId(factor.emailAddressId as string);
      await si.prepareFirstFactor({ strategy: "email_code", emailAddressId: factor.emailAddressId as string });
    }
  }, [phone]);

  // Send OTP once on mount
  useEffect(() => {
    if (!isLoaded || !signIn || !identifier || hasSent.current) return;
    hasSent.current = true;

    signIn.create({ identifier })
      .then(si => prepareCode(si))
      .catch(() => {/* ignore — stale session or network; user can resend */});
  }, [isLoaded, signIn, identifier, prepareCode]);

  // Countdown timer
  useEffect(() => {
    if (resendSeconds <= 0) { setCanResend(true); return; }
    const t = setTimeout(() => setResendSeconds(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendSeconds]);

  async function handleResend() {
    if (!canResend || !signIn || !factorId) return;
    setCanResend(false);
    setResendSeconds(RESEND_SECONDS);
    setDigits(Array(CODE_LENGTH).fill(""));
    setError("");
    const strategy = phone ? "phone_code" : "email_code";
    if (strategy === "phone_code") {
      await signIn.prepareFirstFactor({ strategy: "phone_code", phoneNumberId: factorId });
    } else {
      await signIn.prepareFirstFactor({ strategy: "email_code", emailAddressId: factorId });
    }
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
    if (code.length < CODE_LENGTH || isSubmitting || !signIn) return;
    setIsSubmitting(true);
    setError("");
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: phone ? "phone_code" : "email_code",
        code,
      });
      if (result.status === "complete" && setActive) {
        await setActive({ session: result.createdSessionId });
        // Route based on the now-active session's real role/onboarding status instead
        // of a hardcoded URL — see AuthPanel.tsx's identical pattern for the password
        // path. Without this, every OTP login (Lifter or Admin) landed on the Riser
        // dashboard regardless of role.
        router.push(getPostAuthRedirectForUser());
      }
    } catch (err: unknown) {
      const clerkErr = err as { errors?: { code: string }[] };
      const errCode = clerkErr?.errors?.[0]?.code;
      if (errCode === "form_code_incorrect") {
        setError("Invalid OTP");
      } else if (errCode === "too_many_requests" || errCode === "verification_failed") {
        setError("Too many attempts! Try again in 1 minute");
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
          OTP Verification
        </h1>

        {/* Subtitle */}
        <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-8 xl:mb-10" style={{ color: C.subtitle }}>
          Enter the 6 digit code sent on{" "}
          <span className="text-brand-green font-medium">{identifier}</span>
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
