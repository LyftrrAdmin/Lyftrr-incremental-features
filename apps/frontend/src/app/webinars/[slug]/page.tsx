import type { Metadata } from 'next';
import { Suspense } from 'react';
import { fetchPublicWebinar } from '@/lib/webinar-api';
import { WebinarDetailPage } from '@/components/webinars/WebinarDetailPage';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const w = await fetchPublicWebinar(slug);
    const description = w.description.slice(0, 200);
    return {
      title: `${w.title} — LYFTRR Webinar`,
      description,
      openGraph: { type: 'website', title: w.title, description, siteName: 'Lyftrr' },
      twitter: { card: 'summary', title: w.title, description },
    };
  } catch {
    return { title: 'Webinar — LYFTRR' };
  }
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={null}>
      <WebinarDetailPage slug={slug} />
    </Suspense>
  );
}
