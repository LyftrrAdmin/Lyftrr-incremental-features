import type { Metadata } from 'next';
import { ConnectionsPage, type ConnectionsTab } from '@/components/connections/ConnectionsPage';

export const metadata: Metadata = { title: 'Connections — LYFTRR' };

const TABS: ConnectionsTab[] = ['requests', 'sent', 'connected'];

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = TABS.includes(tab as ConnectionsTab) ? (tab as ConnectionsTab) : 'requests';
  return <ConnectionsPage initialTab={initialTab} />;
}
