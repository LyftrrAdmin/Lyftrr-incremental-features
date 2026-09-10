import type { Metadata } from "next";
import { ComingSoonMarketingPage } from "@/components/landing/ComingSoonMarketingPage";

export const metadata: Metadata = {
  title: "About — LYFTRR",
};

export default function AboutPage() {
  return <ComingSoonMarketingPage title="About LYFTRR" />;
}
