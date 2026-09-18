"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon, CloseIcon, EyeIcon, EyeOffIcon } from "./icons";
import { SubmitButton } from "./SubmitButton";
import { DatePicker } from "@/components/ui/DatePicker";
import { useSignUp } from "@/lib/clerk-react";
import { LANGUAGE_OPTIONS } from "@/lib/user-profile";
import { checkPhoneAvailable } from "@/lib/phone-otp";
import { config } from "@/config";
import type { PlanTier } from "@lyftrr/types";
import { passwordMaskStyle } from "./password-mask-style";

const MIN_SIGNUP_AGE = 18;

// null when dobStr can't be parsed — callers treat that as "no age claim yet",
// not as passing or failing the age gate.
function computeAge(dobStr: string): number | null {
  const dobDate = new Date(dobStr);
  if (Number.isNaN(dobDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dobDate.getFullYear();
  const monthDiff = today.getMonth() - dobDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dobDate.getDate())) age--;
  return age;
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
  label:       "#D6D6D6",
  progressOff: "#213A45",
  chipBg:      "#1D232B",
} as const;

const GENDERS = ["Male", "Female", "Non-binary", "Prefer not to say"];

// Referral attribution: prefers the `lyftrr_ref` cookie (set by /r/[code] for a
// real referral link click), falls back to RefCapture's sessionStorage entry
// (a bare `?ref=code` link that never went through /r/[code]).
function readReferralCode(): string | null {
  const cookieMatch = document.cookie.match(/(?:^|; )lyftrr_ref=([^;]+)/);
  if (cookieMatch?.[1]) return decodeURIComponent(cookieMatch[1]);
  try {
    return sessionStorage.getItem("lyftrr_ref");
  } catch {
    return null;
  }
}

const INPUT_CLASS =
  "w-full h-[46px] xl:h-[48px] 2xl:h-[56px] backdrop-blur-sm rounded-xl border border-transparent px-[18px] font-urbanist font-normal text-[16px] text-white outline-none";


function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 flex-1 min-w-0">
      <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>{label}</label>
      {children}
    </div>
  );
}

export function RegisterPanel() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [languages, setLanguages] = useState<string[]>(["English"]);
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState({ firstName: false, lastName: false, dob: false, gender: false });

  function markTouched(field: keyof typeof touched) {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  }

  const router = useRouter();
  const searchParams = useSearchParams();
  const planTier = searchParams.get("plan") as PlanTier | null;
  const { signUp, isLoaded, setActive } = useSignUp();

  useEffect(() => {
    if (planTier) sessionStorage.setItem("lyftrr_plan", planTier);
  }, [planTier]);

  const dobAge = dob ? computeAge(dob) : null;
  const isUnderage = dobAge !== null && dobAge < MIN_SIGNUP_AGE;
  const maxDob = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - MIN_SIGNUP_AGE);
    return d.toISOString().slice(0, 10);
  }, []);

  const phoneLoginEnabled = config.NEXT_PUBLIC_ENABLE_PHONE_LOGIN;
  const cleanPhone = phone.replace(/\D/g, "");
  // Phone stays optional; once entered under the feature flag it must be a real
  // 10-digit number, since it will be MSG91-OTP-verified right after registration.
  const isPhoneIncomplete = phoneLoginEnabled && cleanPhone.length > 0 && cleanPhone.length !== 10;
  const willVerifyPhone = phoneLoginEnabled && cleanPhone.length === 10;

  const isReady =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    !!email &&
    password.length >= 8 &&
    password === confirmPassword &&
    !!dob &&
    !isUnderage &&
    !!gender;

  function addLanguage(lang: string) {
    if (lang && !languages.includes(lang)) setLanguages((prev) => [...prev, lang]);
  }

  function removeLanguage(lang: string) {
    setLanguages((prev) => prev.filter((l) => l !== lang));
  }

  async function handleRegister() {
    if (!isReady || isPhoneIncomplete || !isLoaded || !signUp) return;
    setIsSubmitting(true);
    setError("");
    setPhoneError("");
    try {
      // Phone can't rely on Clerk's own inline duplicate check (form_identifier_exists
      // below) the way email does, since it's deliberately never attached to
      // signUp.create() — Clerk has no visibility into it at signup time at all (see
      // the comment further down for why). Check availability explicitly, up front,
      // so a taken phone number is caught right here — same step, same moment as the
      // email check — instead of surfacing deep in the flow after email verification,
      // where the user has no easy way back to fix it.
      if (willVerifyPhone) {
        const { available } = await checkPhoneAvailable(`+91${cleanPhone}`);
        if (!available) {
          setPhoneError("An account with this phone number already exists");
          setIsSubmitting(false);
          return;
        }
      }

      // Profile fields Clerk has no first-class schema for travel in unsafeMetadata;
      // the backend Clerk webhook (user.created) validates and syncs them into profiles.
      // Phone is the one exception once it's being MSG91-verified (willVerifyPhone): it's
      // deliberately NEVER attached to signUp.create() at all (see below for why), so
      // there's nothing verified to represent here yet — /api/auth/verify-phone writes
      // the real, verified phone straight to the profile once MSG91 confirms it.
      const unsafeMetadata: Record<string, unknown> = {};
      if (phone.trim() && !willVerifyPhone) unsafeMetadata['phone'] = `+91${phone.trim()}`;
      // Records intent to verify this phone, so it survives even if the user closes the
      // tab between email verification and the phone step — otherwise that intent only
      // ever lived in a URL query param and was lost the moment they navigated away.
      // PendingPhoneReminder (mounted app-wide) reads this to nudge them to finish later,
      // and /api/auth/verify-phone clears it the moment the phone actually gets verified.
      if (willVerifyPhone) unsafeMetadata['pending_phone'] = `+91${cleanPhone}`;
      if (dob) unsafeMetadata['date_of_birth'] = dob;
      if (gender) unsafeMetadata['gender'] = gender;
      if (languages.length > 0) unsafeMetadata['languages'] = languages;
      const refCode = readReferralCode();
      if (refCode) unsafeMetadata['ref'] = refCode;

      // Deliberately NOT passing `phoneNumber` here even when willVerifyPhone: this
      // Clerk instance has "Verify at sign-up" ON for phone, so any phone number
      // attached to the signUp attempt must be verified by CLERK'S OWN SMS strategy
      // before the attempt can ever reach status "complete" — confirmed live
      // (2026-09-17): email verified, phone still attached-but-unverified, and the
      // attempt stayed "missing_requirements" with createdUserId still null. Since we
      // verify the phone ourselves via MSG91 instead, the only way to let the sign-up
      // complete on email alone is to never give Clerk a phone number to track in the
      // first place — MSG91 verification + attachment happens entirely afterward,
      // against the real authenticated user (see msg91-clerk-mobile-otp-auth-spec.md §7).
      const result = await signUp.create({
        emailAddress: email,
        password,
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        ...(Object.keys(unsafeMetadata).length > 0 ? { unsafeMetadata } : {}),
      });
      const phoneQuery = willVerifyPhone ? `&phone=${encodeURIComponent(`+91${cleanPhone}`)}` : "";
      if (result.status === "complete" && setActive) {
        await setActive({ session: result.createdSessionId });
        if (willVerifyPhone) {
          router.push(`/auth/verify-phone?phone=${encodeURIComponent(`+91${cleanPhone}`)}`);
          return;
        }
        // Brand-new user is never onboarded — skip the /dashboard→proxy→/onboarding bounce
        router.push("/onboarding");
        return;
      }
      // Email verification always runs first — it's what actually completes
      // the sign-up and creates the real Clerk User (phone is an optional
      // field on this instance, so it never gates that). Phone verification
      // (MSG91, via VerifyPhonePanel) runs after, against the now-real,
      // authenticated user — see msg91-clerk-mobile-otp-auth-spec.md.
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      router.push(`/auth/verify-email?email=${encodeURIComponent(email)}${phoneQuery}`);
    } catch (err: unknown) {
      const clerkErr = err as { errors?: { code: string }[] };
      const code = clerkErr?.errors?.[0]?.code;
      // Only ever email_address here — phone is never attached to signUp.create(),
      // so Clerk can't raise this for a phone number; that case is caught earlier by
      // the checkPhoneAvailable() call above instead.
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
    <div className="flex flex-col flex-1 px-6 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-12 2xl:px-[59px] 2xl:py-8">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      {/* Step progress — decorative only for now, this page isn't a multi-step flow yet */}
      <div className="flex gap-2 mt-4 mb-4 2xl:mt-6 2xl:mb-7">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`flex-1 h-1 rounded-[100px] ${i === 0 ? "brand-gradient-bg" : ""}`}
            style={i !== 0 ? { background: C.progressOff } : undefined}
          />
        ))}
      </div>

      {/* Content */}
      <div className="flex flex-col flex-1">

        {/* Heading */}
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-2">
          Get Started
        </h1>

        {/* Subtitle */}
        <p className="font-urbanist font-normal text-lg 2xl:text-xl leading-relaxed m-0 mb-4 2xl:mb-7" style={{ color: C.subtitle }}>
          Enter these details to create your account
        </p>

        {/* Form fields */}
        <div className="flex flex-col gap-2.5 2xl:gap-4 mb-3">

          {/* First / Last name */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-5">
            <Field label="First Name">
              <input
                type="text"
                placeholder="Enter"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value.replace(/[^A-Za-z '-]/g, ""))}
                onBlur={() => markTouched("firstName")}
                className={INPUT_CLASS}
                style={{ background: C.inputBg }}
              />
              {touched.firstName && !firstName.trim() && (
                <p className="font-outfit text-xs text-red-500 m-0">First name is required</p>
              )}
            </Field>
            <Field label="Last Name">
              <input
                type="text"
                placeholder="Enter"
                value={lastName}
                onChange={(e) => setLastName(e.target.value.replace(/[^A-Za-z '-]/g, ""))}
                onBlur={() => markTouched("lastName")}
                className={INPUT_CLASS}
                style={{ background: C.inputBg }}
              />
              {touched.lastName && !lastName.trim() && (
                <p className="font-outfit text-xs text-red-500 m-0">Last name is required</p>
              )}
            </Field>
          </div>

          {/* Phone — optional; verified by OTP right after submit when phone login is enabled */}
          <div className="flex gap-2.5">
            <div
              className="w-[75px] h-[46px] xl:w-[83px] xl:h-[48px] 2xl:h-[56px] backdrop-blur-sm rounded-xl shrink-0 flex items-center justify-center gap-1.5"
              style={{ background: C.inputBg }}
            >
              <span className="text-[16px]">🇮🇳</span>
              <span className="font-urbanist font-normal text-[16px]" style={{ color: C.placeholder }}>+91</span>
            </div>
            <input
              type="tel"
              placeholder="Phone number"
              value={phone}
              onChange={(e) => { setPhone(e.target.value.replace(/\D/g, "").slice(0, 10)); setPhoneError(""); }}
              className={`${INPUT_CLASS} ${isPhoneIncomplete || phoneError ? "border-red-500" : ""}`}
              style={{ background: C.inputBg }}
            />
          </div>
          {isPhoneIncomplete && (
            <p className="font-outfit text-xs text-red-500 m-0">Enter a valid 10-digit phone number, or leave blank</p>
          )}
          {!isPhoneIncomplete && phoneError && (
            <p className="font-outfit text-xs text-red-500 m-0">{phoneError}</p>
          )}

          {/* Email */}
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setError(""); }}
            className={`${INPUT_CLASS} ${error ? "border-red-500" : ""}`}
            style={{ background: C.inputBg }}
          />

          {/* Password + Confirm password */}
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }}
              className={`${INPUT_CLASS} pr-12 ${error ? "border-red-500" : ""}`}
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
          <div className="relative">
            <input
              type={showConfirmPassword ? "text" : "password"}
              placeholder="Confirm password"
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
              className={`${INPUT_CLASS} pr-12 ${error ? "border-red-500" : ""}`}
              style={{ background: C.inputBg, ...passwordMaskStyle(!showConfirmPassword, confirmPassword.length > 0) }}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(p => !p)}
              className="absolute right-4 top-1/2 -translate-y-1/2 bg-transparent border-none cursor-pointer p-0 transition-colors"
              style={{ color: C.placeholder }}
            >
              {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          {error && <p className="font-outfit text-xs text-red-500 m-0">{error}</p>}
          {!error && password.length > 0 && password.length < 8 && (
            <p className="font-outfit text-xs m-0" style={{ color: C.link }}>Password must be at least 8 characters</p>
          )}
          {confirmPassword.length > 0 && (
            <p
              className={`font-outfit text-xs text-red-500 m-0 ${
                !error && password !== confirmPassword ? "visible" : "invisible"
              }`}
            >
              Passwords don&apos;t match
            </p>
          )}

          {/* DOB / Gender — placeholder-style fields, no separate label above (per Figma) */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-5">
            <div className="flex-1 min-w-0">
              <DatePicker
                value={dob}
                onChange={setDob}
                max={maxDob}
                onTouched={() => markTouched("dob")}
                placeholder="Date of birth"
                triggerClassName={INPUT_CLASS}
                triggerStyle={{ background: C.inputBg, color: dob ? undefined : C.placeholder }}
              />
              {isUnderage && (
                <p className="font-outfit text-xs text-red-500 m-0 mt-1.5">You must be 18 or older to sign up</p>
              )}
              {!isUnderage && touched.dob && !dob && (
                <p className="font-outfit text-xs text-red-500 m-0 mt-1.5">Date of birth is required</p>
              )}
            </div>
            <div className="relative flex-1 min-w-0">
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                onBlur={() => markTouched("gender")}
                className={`${INPUT_CLASS} pr-12 appearance-none`}
                style={{ background: C.inputBg, color: gender ? "#fff" : C.placeholder }}
              >
                <option value="" disabled>Select Gender</option>
                {GENDERS.map((g) => (
                  <option key={g} value={g} style={{ color: "#000" }}>{g}</option>
                ))}
              </select>
              <span className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.placeholder }}>
                <ChevronDownIcon />
              </span>
              {touched.gender && !gender && (
                <p className="font-outfit text-xs text-red-500 m-0 mt-1">Gender is required</p>
              )}
            </div>
          </div>

          {/* Language */}
          <Field label="Language">
            <div className="relative">
              <select
                value=""
                onChange={(e) => addLanguage(e.target.value)}
                className={`${INPUT_CLASS} pr-12 appearance-none`}
                style={{ background: C.inputBg, color: C.placeholder }}
              >
                <option value="" disabled>Add Language</option>
                {LANGUAGE_OPTIONS.filter((l) => !languages.includes(l)).map((l) => (
                  <option key={l} value={l} style={{ color: "#000" }}>{l}</option>
                ))}
              </select>
              <span className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.placeholder }}>
                <ChevronDownIcon />
              </span>
            </div>
          </Field>
          {languages.length > 0 && (
            <div className="flex flex-wrap gap-3 -mt-1">
              {languages.map((lang) => (
                <div
                  key={lang}
                  className="relative flex items-center rounded-[6px] px-3 py-1.5"
                  style={{ background: C.chipBg }}
                >
                  <span className="font-outfit text-xs brand-gradient-text">{lang}</span>
                  <button
                    type="button"
                    onClick={() => removeLanguage(lang)}
                    aria-label={`Remove ${lang}`}
                    className="absolute -top-1.5 -right-1.5 flex items-center justify-center w-4 h-4 rounded-full bg-brand-green text-black border-none cursor-pointer p-0"
                  >
                    <CloseIcon />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Required for Clerk's Smart CAPTCHA bot protection during password sign-up —
            kept right above the submit button (not up near the logo) so it's still on
            screen on mobile, where the button sits well below the fold. */}
        <div id="clerk-captcha" className="mb-3" />

        <SubmitButton
          onClick={handleRegister}
          disabled={!isReady || isPhoneIncomplete || isSubmitting || !isLoaded}
          loading={isSubmitting}
          label="Proceed"
          loadingLabel="Creating account…"
          className="mt-2 mb-3 2xl:mt-4"
          style={{ background: (!isReady || isPhoneIncomplete || isSubmitting) ? `${C.btnBg}66` : C.btnBg }}
        />

        {/* Terms of Service */}
        <p className="font-urbanist text-sm text-center mt-1 mb-0 leading-relaxed" style={{ color: C.tos }}>
          By continuing, you agree to our{" "}
          <a href="/terms" className="text-brand-green no-underline hover:underline">Terms of Service</a>
          {" "}and{" "}
          <a href="/privacy" className="text-brand-green no-underline hover:underline">Privacy Policy</a>
        </p>

      </div>

      {/* Sign in link — pinned to bottom, outside justify-center so it doesn't steal centering space */}
      <p className="text-center font-outfit font-normal text-sm mt-6 xl:mt-8 mb-0" style={{ color: C.link }}>
        Already have an account?{" "}
        <a href="/auth" className="brand-gradient-text font-semibold no-underline">
          Sign In
        </a>
      </p>
    </div>
  );
}
