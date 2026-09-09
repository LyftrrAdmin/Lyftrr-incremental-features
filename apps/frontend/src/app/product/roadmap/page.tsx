import type { Metadata } from "next";
import { MarketingPageLayout, FeatureList } from "@/components/landing/MarketingPageLayout";

export const metadata: Metadata = {
  title: "The Adaptive Roadmap — LYFTRR",
};

const FEATURES = [
  {
    icon: "🧭",
    title: "Stages, not just a checklist",
    body: "Your trajectory is broken into stages (e.g. Senior Engineer → Tech Lead → EM), each with its own milestones.",
  },
  {
    icon: "🏁",
    title: "Milestones with real value",
    body: "Every milestone carries a projected ROI in INR, so you can see exactly what completing it is worth.",
  },
  {
    icon: "📋",
    title: "Weekly missions",
    body: "A focused set of this-week actions tied to your current stage, refreshed automatically as you go.",
  },
  {
    icon: "🔄",
    title: "Regenerate anytime",
    body: "Goals change. Regenerate your trajectory whenever your ambition, timeline or constraints shift.",
  },
];

export default function RoadmapPage() {
  return (
    <MarketingPageLayout
      eyebrow="The Adaptive Roadmap"
      title="A living roadmap that tracks real progress."
      intro="Not a static PDF — your roadmap adapts as you complete milestones, updates your ROI in real time, and tells you exactly what to work on this week."
      ctaHref="/auth"
      ctaLabel="Get Started Free"
    >
      <FeatureList items={FEATURES} />
    </MarketingPageLayout>
  );
}
