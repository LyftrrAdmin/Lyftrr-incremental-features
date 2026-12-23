import type { Metadata } from 'next';
import { WebinarRoom } from '@/components/webinars/WebinarRoom';

// Guests arrive with their private registration token in ?t=: never index this page or leak the URL.
export const metadata: Metadata = { title: 'Webinar room — LYFTRR', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  return <WebinarRoom id={id} token={typeof t === 'string' && t ? t : undefined} />;
}
