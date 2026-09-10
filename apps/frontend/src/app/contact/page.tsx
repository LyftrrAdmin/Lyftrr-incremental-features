import type { Metadata } from "next";
import { ComingSoonMarketingPage } from "@/components/landing/ComingSoonMarketingPage";

export const metadata: Metadata = {
  title: "Contact — LYFTRR",
};

export default function ContactPage() {
  return <ComingSoonMarketingPage title="Contact" />;
}
