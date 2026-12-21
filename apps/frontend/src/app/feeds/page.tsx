import { FeedsPage } from '@/components/feeds/FeedsPage';

export default async function FeedsRoute({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const tabParam = params.tab;
  let initialTab: 'For You' | 'Posts' | 'Articles' = 'For You';
  if (tabParam === 'posts') initialTab = 'Posts';
  if (tabParam === 'articles') initialTab = 'Articles';

  return <FeedsPage initialTab={initialTab} showArticleInFeed={initialTab !== 'Posts'} />;
}
