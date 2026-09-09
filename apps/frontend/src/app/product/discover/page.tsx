import type { Metadata } from "next";
import { MarketingPageLayout, FeatureList } from "@/components/landing/MarketingPageLayout";

export const metadata: Metadata = {
  title: "Discover Plan — LYFTRR",
};

const FEATURES = [
  {
    icon: "⚡",
    title: "Your AI career trajectory",
    body: "3–4 personalised trajectories generated from your role, skills and ambition, each with a match %, timeline, and ROI estimate.",
  },
  {
    icon: "📈",
    title: "Stage & ROI tracking",
    body: "See your overall stage progress and the value you've unlocked so far, in INR.",
  },
  {
    icon: "⭐",
    title: "Browse verified Lifters",
    body: "Explore the Lifter marketplace and see who's available to mentor you, before you commit to a plan.",
  },
];

export default function DiscoverPage() {
  return (
    <MarketingPageLayout
      eyebrow="The Discover Plan"
      title="Start free. See your trajectory."
      intro="Get a taste of AI-generated career trajectories, perfect for testing the waters. Weekly missions, skill-progress tracking, and your next milestone unlock on the Rise plan."
      ctaHref="/auth"
      ctaLabel="Start Free"
    >
      <FeatureList items={FEATURES} />
    </MarketingPageLayout>
  );
}
