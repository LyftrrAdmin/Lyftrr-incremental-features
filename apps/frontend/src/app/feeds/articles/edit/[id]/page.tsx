import { CreateArticlePage } from '@/components/feeds/CreateArticlePage';

export default async function EditArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CreateArticlePage draftId={id} />;
}
