import { notFound } from 'next/navigation';
// import { FeedsPage } from '@/components/feeds/FeedsPage';

// Feeds has no backend and isn't built — the nav's "Feeds" link already
// reflects this (null href -> "Coming Soon" popup, see DashboardTopBar).
// This route used to render FeedsPage gated behind Accelerate, disagreeing
// with the nav about whether the feature exists at all (D97).
export default function FeedsAllPage() {
  notFound();
  // return <FeedsPage initialTab="For You" showArticleInFeed />;
}
