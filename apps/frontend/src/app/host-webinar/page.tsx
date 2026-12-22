import type { Metadata } from 'next';
import { HostWebinarPage } from '@/components/webinars/HostWebinarPage';

export const metadata: Metadata = { title: 'Host a webinar — LYFTRR' };

export default function Page() {
  return <HostWebinarPage />;
}
