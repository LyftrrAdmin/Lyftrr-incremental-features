// eslint-disable-next-line no-restricted-imports
import { currentUser } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AdminTopBar } from '@/components/admin/AdminTopBar';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();

  // Two admin conventions coexist (see CLAUDE.md "Admin Routing Invariant"):
  // publicMetadata.isAdmin (current, DB-synced, readable client-side too) and the
  // legacy privateMetadata.role — either one qualifies.
  const isAdmin =
    (user?.publicMetadata as { isAdmin?: boolean } | undefined)?.isAdmin === true ||
    (user?.privateMetadata as { role?: string } | undefined)?.role === 'admin';

  if (!user || !isAdmin) {
    redirect('/');
  }

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <AdminTopBar />
      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        {children}
      </main>
    </div>
  );
}
