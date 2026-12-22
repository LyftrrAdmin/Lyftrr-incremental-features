import { redirect } from 'next/navigation';
import { riserConnectHref, type RiserConnectView } from '@/lib/peer-connect';

// Connections now live on Connect > Risers. Kept as a redirect so older
// links and notifications (/connections?tab=requests|sent|connected) still land in the right place.
const VIEWS: RiserConnectView[] = ['requests', 'sent', 'connected'];

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  redirect(riserConnectHref(VIEWS.includes(tab as RiserConnectView) ? (tab as RiserConnectView) : 'requests'));
}
