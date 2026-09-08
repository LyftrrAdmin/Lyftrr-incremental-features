import type { Metadata } from "next";
import { ComingSoonMarketingPage } from "@/components/landing/ComingSoonMarketingPage";

export const metadata: Metadata = {
  title: "Blog — LYFTRR",
};

export default function BlogPage() {
  return <ComingSoonMarketingPage title="Blog" />;
}
