import type { Metadata } from "next";
import { ComingSoonMarketingPage } from "@/components/landing/ComingSoonMarketingPage";

export const metadata: Metadata = {
  title: "Careers — LYFTRR",
};

export default function CareersPage() {
  return <ComingSoonMarketingPage title="Careers" />;
}
