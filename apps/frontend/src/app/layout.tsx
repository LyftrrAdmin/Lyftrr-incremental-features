import type { Metadata } from "next";
import { Geist, Geist_Mono, Outfit, Urbanist } from "next/font/google";
import { Suspense } from "react";
// eslint-disable-next-line no-restricted-imports
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { navConfig, validateNavConfig } from "../nav.config";
import { RefCapture } from "../components/RefCapture";
import { TokenSync } from "../components/auth/TokenSync";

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
      <body suppressHydrationWarning className="min-h-full flex flex-col bg-[var(--color-base)] text-[var(--color-text-primary)]">
        <ClerkProvider appearance={{ cssLayerName: "clerk" }}>
          <Suspense>
            <RefCapture />
          </Suspense>
          <TokenSync />
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
