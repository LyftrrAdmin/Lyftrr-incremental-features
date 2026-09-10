import type { Metadata } from "next";
import { MarketingPageLayout, FeatureList } from "@/components/landing/MarketingPageLayout";

export const metadata: Metadata = {
  title: "For a Lifter — LYFTRR",
};

const FEATURES = [
  {
    icon: "🎓",
    title: "Get verified, get discovered",
    body: "Complete credential verification and appear in the Lifter marketplace for Risers to find and book.",
  },
  {
    icon: "🗓️",
    title: "Your offerings, your availability",
    body: "Set your own session types, pricing and availability. Meet over video, built on 100ms.",
  },
  {
    icon: "🔒",
    title: "Escrow-protected payouts",
    body: "Session fees are held in escrow and released to you via RazorPayX once a session completes.",
  },
  {
    icon: "🔗",
    title: "LinkedIn-verified credibility",
    body: "Connect LinkedIn to strengthen your profile and speed up verification.",
  },
];

export default function ForALifterPage() {
  return (
    <MarketingPageLayout
      eyebrow="For Lifters"
      title="Mentor the next generation. Get paid for it."
      intro="LYFTRR connects senior professionals with Risers who want exactly the guidance you can offer — on your schedule, at your price, with secure payouts handled for you."
      ctaHref="/auth"
      ctaLabel="Become a Lifter"
    >
      <FeatureList items={FEATURES} />
    </MarketingPageLayout>
  );
}
