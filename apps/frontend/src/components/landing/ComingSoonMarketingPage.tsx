import { MarketingPageLayout } from "./MarketingPageLayout";

interface ComingSoonMarketingPageProps {
  title: string;
}

// Shared placeholder for footer Company-column pages (About, Blog, Careers,
// Contact) that have no real content yet — same tone as the "Feeds — Coming
// Soon" nav popup (see DashboardTopBar.tsx), so a direct visit reads as an
// honest "not built yet" rather than a broken link or fabricated content.
export function ComingSoonMarketingPage({ title }: ComingSoonMarketingPageProps) {
  return (
    <MarketingPageLayout
      eyebrow="Coming Soon"
      title={title}
      intro="This page isn't available yet. We're working on it — check back soon."
      ctaHref="/"
      ctaLabel="Back to Home"
    />
  );
}
