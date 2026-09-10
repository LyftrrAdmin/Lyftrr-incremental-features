import type { Metadata } from "next";
import { MarketingPageLayout, FeatureList } from "@/components/landing/MarketingPageLayout";

export const metadata: Metadata = {
  title: "For a Riser — LYFTRR",
};

const FEATURES = [
  {
    icon: "⚡",
    title: "AI trajectories in 30 seconds",
    body: "Tell us your current role and ambition. Our AI generates 3–4 personalised career trajectories with match %, timeline, and ROI.",
  },
  {
    icon: "⭐",
    title: "Learn from verified Lifters",
    body: "Book 1:1 mentorship with senior professionals who've already made the moves you want to make.",
  },
  {
    icon: "🗺️",
    title: "An adaptive roadmap",
    body: "Your trajectory breaks down into stages, milestones and weekly missions that adapt as you progress.",
  },
  {
    icon: "₹",
    title: "ROI in rupees, not abstractions",
    body: "Real salary projections in INR and a timeline in months, so you know exactly what a milestone is worth.",
  },
];

export default function ForARiserPage() {
  return (
    <MarketingPageLayout
      eyebrow="For Risers"
      title="Stop guessing what's next in your career."
      intro="LYFTRR gives early-to-mid career professionals a personalised, AI-generated roadmap — then connects you with the senior mentors who've already walked it."
      ctaHref="/auth"
      ctaLabel="Get Started Free"
    >
      <FeatureList items={FEATURES} />
    </MarketingPageLayout>
  );
}
