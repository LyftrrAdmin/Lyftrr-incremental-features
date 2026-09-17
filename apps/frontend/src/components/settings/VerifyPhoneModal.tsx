"use client";

import { useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/auth/SubmitButton";
import {
  checkPhoneAvailable,
  sendPhoneOtp,
  verifyOtpForRegistration,
  OtpApiError,
} from "@/lib/phone-otp";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

type Step = "enter-phone" | "enter-otp";

interface VerifyPhoneModalProps {
  open: boolean;
  onClose: () => void;
  /** Pre-fills the phone step, e.g. from unsafeMetadata.pending_phone. Digits only or E.164 — either is normalized. */
  initialPhone?: string;
  onVerified?: () => void;
}

function stripCountryCode(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^91/, "").slice(0, 10);
}

/**
 * Self-contained "add/verify phone" flow for use outside registration — reached
 * from PendingPhoneReminder's "Verify now" and from Settings > Profile, for
 * anyone who abandoned the registration-time phone step (or never provided one).
 * Deliberately a modal, not a route: this is a short, one-off action, not a
 * distinct page a user would ever navigate to directly or bookmark.
 */
export function VerifyPhoneModal({ open, onClose, initialPhone, onVerified }: VerifyPhoneModalProps) {
  const [step, setStep] = useState<Step>("enter-phone");
  const [phoneDigits, setPhoneDigits] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [checking, setChecking] = useState(false);

  const [otpDigits, setOtpDigits] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const [otpError, setOtpError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(RESEND_SECONDS);
  const [canResend, setCanResend] = useState(false);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Reset to a clean first step every time the modal is (re)opened.
  useEffect(() => {
    if (!open) return;
    setStep("enter-phone");
    setPhoneDigits(initialPhone ? stripCountryCode(initialPhone) : "");
    setPhoneError("");
    setOtpDigits(Array(CODE_LENGTH).fill(""));
    setOtpError("");
    setResendSeconds(RESEND_SECONDS);
    setCanResend(false);
  }, [open, initialPhone]);

  useEffect(() => {
    if (step !== "enter-otp" || resendSeconds <= 0) return;
    const t = setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [step, resendSeconds]);
  useEffect(() => {
    if (step === "enter-otp" && resendSeconds <= 0) setCanResend(true);
  }, [step, resendSeconds]);

  if (!open) return null;

  const fullPhone = `+91${phoneDigits}`;
  const isPhoneValid = phoneDigits.length === 10;

  async function handleContinue() {
    if (!isPhoneValid || checking) return;
    setChecking(true);
    setPhoneError("");
    try {
      const { available } = await checkPhoneAvailable(fullPhone);
      if (!available) {
        setPhoneError("An account with this phone number already exists");
        return;
      }
      await sendPhoneOtp(fullPhone).catch(() => {/* surfaced on resend/submit instead */});
      setStep("enter-otp");
      setResendSeconds(RESEND_SECONDS);
      setCanResend(false);
    } catch {
      setPhoneError("Something went wrong. Please try again.");
    } finally {
      setChecking(false);
    }
  }

  async function handleResend() {
    if (!canResend) return;
    setCanResend(false);
    setResendSeconds(RESEND_SECONDS);
    setOtpDigits(Array(CODE_LENGTH).fill(""));
    setOtpError("");
    await sendPhoneOtp(fullPhone).catch(() => {/* surfaced on next submit instead */});
    otpInputRefs.current[0]?.focus();
  }

  function handleOtpChange(index: number, value: string) {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    setOtpError("");
    if (digit && index < CODE_LENGTH - 1) otpInputRefs.current[index + 1]?.focus();
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) otpInputRefs.current[index - 1]?.focus();
  }

  function handleOtpPaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, CODE_LENGTH);
    const next = Array(CODE_LENGTH).fill("");
    pasted.split("").forEach((ch, i) => { next[i] = ch; });
    setOtpDigits(next);
    otpInputRefs.current[Math.min(pasted.length, CODE_LENGTH - 1)]?.focus();
  }

  async function handleVerify() {
    const code = otpDigits.join("");
    if (code.length < CODE_LENGTH || verifying) return;
    setVerifying(true);
    setOtpError("");
    try {
      await verifyOtpForRegistration(fullPhone, code);
      onVerified?.();
      onClose();
    } catch (err: unknown) {
      if (err instanceof OtpApiError) {
        if (err.code === "invalid_otp") setOtpError("Invalid code");
        else if (err.code === "otp_expired") setOtpError("This code has expired — request a new one");
        else if (err.code === "rate_limited") setOtpError("Too many attempts! Try again in 1 minute");
        else if (err.code === "phone_already_in_use") setOtpError("This phone number is already registered to another account");
        else setOtpError("Something went wrong. Please try again.");
      } else {
        setOtpError("Something went wrong. Please try again.");
      }
    } finally {
      setVerifying(false);
    }
  }

  const otpFilled = otpDigits.every((d) => d !== "");
  const otpHasError = !!otpError;
  const otpLocked = otpError.includes("Too many");

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-md rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={step === "enter-phone" ? "Add phone number" : "Verify phone number"}
      >
        <div className="mb-6 flex items-start justify-between">
          <h2 className="font-outfit text-xl font-semibold text-white">
            {step === "enter-phone" ? "Add phone number" : "Verify your phone"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border-none bg-transparent p-1 font-outfit text-xl leading-none text-dash-text-faint hover:text-white"
          >
            ×
          </button>
        </div>

        {step === "enter-phone" ? (
          <>
            <p className="mb-4 font-outfit text-sm text-dash-text-faint">
              Add a phone number to enable phone-based sign-in.
            </p>
            <div className="mb-2 flex gap-2.5">
              <div className="flex h-[46px] w-[70px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-dash-input-bg">
                <span className="text-[16px]">🇮🇳</span>
                <span className="font-urbanist text-[16px] text-dash-text-faint">+91</span>
              </div>
              <input
                type="tel"
                placeholder="Phone number"
                value={phoneDigits}
                onChange={(e) => { setPhoneDigits(e.target.value.replace(/\D/g, "").slice(0, 10)); setPhoneError(""); }}
                className={`h-[46px] flex-1 rounded-xl bg-dash-input-bg px-4 font-urbanist text-[16px] text-white outline-none ${phoneError ? "border border-accent-red" : "border border-transparent"}`}
              />
            </div>
            {phoneError && <p className="mb-4 font-outfit text-xs text-accent-red">{phoneError}</p>}
            <SubmitButton
              onClick={() => void handleContinue()}
              disabled={!isPhoneValid || checking}
              loading={checking}
              label="Continue"
              loadingLabel="Checking…"
              className="mt-2 bg-auth-btn disabled:opacity-40"
            />
          </>
        ) : (
          <>
            <p className="mb-6 font-outfit text-sm text-dash-text-faint">
              Enter the 6 digit code sent on <span className="font-medium text-brand-green">{fullPhone}</span>
            </p>
            <div className="mb-2 flex gap-2" onPaste={handleOtpPaste}>
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => { otpInputRefs.current[i] = el; }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  className={`h-14 min-w-0 flex-1 rounded-xl border-2 bg-dash-input-bg text-center font-outfit text-xl font-semibold text-white outline-none transition-colors ${
                    otpHasError ? "border-accent-red" : "border-transparent focus:border-brand-green"
                  }`}
                />
              ))}
            </div>
            <p className={`mb-3 font-outfit text-sm text-accent-red transition-opacity ${otpHasError ? "opacity-100" : "opacity-0"}`} aria-live="polite">
              {otpError || "placeholder"}
            </p>
            <p className="mb-6 font-urbanist text-sm text-dash-text-faint">
              Didn&apos;t receive the code?{" "}
              {canResend ? (
                <button type="button" onClick={() => void handleResend()} className="border-none bg-transparent p-0 font-semibold text-brand-green underline-offset-2 hover:underline">
                  Resend
                </button>
              ) : (
                <span>You can resend in <span className="text-brand-green">{resendSeconds} secs</span></span>
              )}
            </p>
            <SubmitButton
              onClick={() => void handleVerify()}
              disabled={!otpFilled || verifying || otpLocked}
              loading={verifying}
              label="Verify"
              loadingLabel="Verifying…"
              className="bg-auth-btn disabled:opacity-40"
            />
          </>
        )}
      </div>
    </div>
  );
}
