import { notFound } from 'next/navigation';
// import { FeedsPage } from '@/components/feeds/FeedsPage';

// See feeds-all/page.tsx — same orphaned, not-built Feeds cluster (D97).
export default function FeedsPostPage() {
  notFound();
  // return <FeedsPage initialTab="Posts" showArticleInFeed={false} />;
}
