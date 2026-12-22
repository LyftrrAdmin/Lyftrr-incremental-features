import type { Metadata } from 'next';
import { MyWebinarsPage } from '@/components/webinars/MyWebinarsPage';

export const metadata: Metadata = { title: 'My webinars — LYFTRR' };

export default function Page() {
  return <MyWebinarsPage />;
}
