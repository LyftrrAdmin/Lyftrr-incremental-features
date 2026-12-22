import type { Metadata } from 'next';
import { GuestJoinPage } from '@/components/webinars/GuestJoinPage';

// A personal link: never index it or send the token to other sites.
export const metadata: Metadata = { title: 'Your webinar registration — LYFTRR', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestJoinPage token={token} />;
}
