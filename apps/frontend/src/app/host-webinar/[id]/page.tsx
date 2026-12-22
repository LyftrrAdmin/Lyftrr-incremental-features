import type { Metadata } from 'next';
import { HostWebinarPage } from '@/components/webinars/HostWebinarPage';

export const metadata: Metadata = { title: 'Manage webinar — LYFTRR' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HostWebinarPage id={id} />;
}
