import type { Metadata } from 'next';
import { WebinarsPage } from '@/components/webinars/WebinarsPage';

export const metadata: Metadata = {
  title: 'Webinars — LYFTRR',
  description: 'Live sessions from Lyftrr Lifters: learn a skill, ask questions, and meet people on the same path.',
};

export default function Page() {
  return <WebinarsPage />;
}
