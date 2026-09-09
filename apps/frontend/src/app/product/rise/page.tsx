import type { Metadata } from "next";
import { MarketingPageLayout, FeatureList } from "@/components/landing/MarketingPageLayout";

export const metadata: Metadata = {
  title: "Rise Plan — LYFTRR",
};

const FEATURES = [
  {
    icon: "🎯",
    title: "Your next milestone, unlocked",
    body: "See exactly which milestone to work on next, instead of just your overall progress.",
  },
  {
    icon: "📋",
    title: "Weekly missions",
    body: "A fresh set of this-week actions tied to your current stage, refreshed automatically as you go.",
  },
  {
    icon: "🧠",
    title: "Skill progress tracking",
    body: "A breakdown of how your skills are developing across the trajectory, not just a single percentage.",
  },
  {
    icon: "✓",
    title: "Everything in Discover",
    body: "Your full AI trajectory, stage/ROI tracking, and the Lifter marketplace, included.",
  },
];

export default function RisePage() {
  return (
    <MarketingPageLayout
      eyebrow="The Rise Plan"
      title="Act on your trajectory with confidence."
      intro="Everything you need to turn your AI-generated trajectory into real, weekly progress — your next milestone, this week's missions, and how your skills are actually developing."
      ctaHref="/auth"
      ctaLabel="Get Rise"
    >
      <FeatureList items={FEATURES} />
    </MarketingPageLayout>
  );
}
