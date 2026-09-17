import type { Metadata } from "next";
import { Geist, Geist_Mono, Outfit, Urbanist } from "next/font/google";
import { Suspense } from "react";
// eslint-disable-next-line no-restricted-imports
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { navConfig, validateNavConfig } from "../nav.config";
import { RefCapture } from "../components/RefCapture";
import { TokenSync } from "../components/auth/TokenSync";
import { AiDisclosureFooter } from "../components/AiDisclosureFooter";
import { IdleTimeoutGuard } from "../components/IdleTimeoutGuard";
import { PendingPhoneReminder } from "../components/settings/PendingPhoneReminder";
// Disabled — full-screen overlay was firing too often (any fetch over 150ms)
// and made the site feel slow. Uncomment to re-enable.
// import { GlobalLoadingOverlay } from "../components/ui/GlobalLoadingOverlay";
import { PlanProvider } from "../contexts/PlanContext";

// Fast-fail on invalid nav config — catches misconfigured roles at startup (Constitution V)
validateNavConfig(navConfig);

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const urbanist = Urbanist({
  variable: "--font-urbanist",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "LYFTRR - We Lift. You Rise.",
  description: "AI-powered mentorship platform connecting Risers and Lifters",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} ${urbanist.variable} h-full antialiased`}
    >
      {/* paddingBottom reserves room for AiDisclosureFooter's fixed bar so
          normal in-flow page content never sits underneath it. The footer
          measures its own rendered height (it can wrap to more than one
          line depending on viewport width) and publishes it via the
          --ai-disclosure-footer-height CSS variable, so this always reserves
          exactly enough space instead of guessing a fixed value. The 4rem
          fallback only applies before the footer's first measurement.
          Purely a flow-content safeguard: it has no effect on fixed-position
          overlay screens (e.g. TwoPanelShell's overlay variant), which the
          footer already clears via its own z-index instead. */}
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-[var(--color-base)] text-[var(--color-text-primary)]"
        style={{ paddingBottom: 'var(--ai-disclosure-footer-height, 4rem)' }}
      >
        <ClerkProvider appearance={{ cssLayerName: "clerk" }}>
          <PlanProvider>
            <Suspense>
              <RefCapture />
            </Suspense>
            <TokenSync />
            <IdleTimeoutGuard />
            {/* <GlobalLoadingOverlay /> */}
            <PendingPhoneReminder />
            {children}
            <AiDisclosureFooter />
          </PlanProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
