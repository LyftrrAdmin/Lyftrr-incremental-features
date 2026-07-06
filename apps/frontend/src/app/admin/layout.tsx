// eslint-disable-next-line no-restricted-imports
import { currentUser } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AdminNav } from '@/components/admin/AdminNav';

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

  const email = user.emailAddresses[0]?.emailAddress ?? '';

  return (
    <div className="min-h-screen flex flex-col bg-base text-text-primary">
      {/* Top header */}
      <header className="h-14 flex items-center justify-between px-6 border-b border-elevated bg-card shrink-0">
        <div className="flex items-center gap-1">
          <span className="font-bold text-accent-cyan tracking-tight">LYFTRR</span>
          <span className="text-text-secondary text-sm"> Admin</span>
        </div>
        <span className="text-text-secondary text-sm">{email}</span>
      </header>

      {/* Body */}
      <div className="flex flex-1 min-h-0">
        <AdminNav />
        <main className="flex-1 overflow-auto p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
