"use client";

import { useState } from "react";
import { OAuthProviderList } from "./OAuthProviderList";

type Tab = "signup" | "signin";

export function AuthPanel() {
  const [tab, setTab] = useState<Tab>("signup");

  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-[var(--color-card)] px-8 py-16 lg:w-[45%]">
      <div className="w-full max-w-sm">
        <h2 className="mb-6 text-3xl font-bold tracking-tight text-white">Welcome</h2>

        {/* Sign Up / Sign In toggle */}
        <div className="mb-8 flex rounded-full bg-[var(--color-elevated)] p-1">
          <button
            onClick={() => setTab("signup")}
            className={[
              "flex-1 rounded-full py-2 text-sm font-semibold transition-all",
              tab === "signup"
                ? "bg-[var(--color-accent-cyan)] text-[#121212]"
                : "text-[var(--color-text-secondary)] hover:text-white",
            ].join(" ")}
          >
            Sign Up
          </button>
          <button
            onClick={() => setTab("signin")}
            className={[
              "flex-1 rounded-full py-2 text-sm font-semibold transition-all",
              tab === "signin"
                ? "bg-[var(--color-accent-cyan)] text-[#121212]"
                : "text-[var(--color-text-secondary)] hover:text-white",
            ].join(" ")}
          >
            Sign In
          </button>
        </div>

        <OAuthProviderList />

        <p className="mt-6 text-center text-xs text-[var(--color-text-muted)]">
          By continuing, you agree to the{" "}
          <a href="#" className="underline hover:text-white transition-colors">Terms of Service</a>
          {" "}and{" "}
          <a href="#" className="underline hover:text-white transition-colors">Privacy Policy</a>
        </p>
      </div>
    </div>
  );
}
