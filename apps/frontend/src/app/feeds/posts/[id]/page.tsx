import { FeedsDetailsPage } from '@/components/feeds/FeedsDetailsPage';

export default async function FeedPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FeedsDetailsPage postId={id} />;
}
