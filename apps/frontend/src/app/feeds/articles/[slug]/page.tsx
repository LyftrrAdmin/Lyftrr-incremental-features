import { FeedsDetailsPage } from '@/components/feeds/FeedsDetailsPage';

export default async function FeedArticleSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <FeedsDetailsPage slug={slug} />;
}
