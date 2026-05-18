'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function RiseLoadingPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/trajectory/generating');
  }, [router]);
  return (
    <div className="min-h-screen flex items-center justify-center bg-base">
      <p className="text-sm text-zinc-400">Redirecting to trajectory setup…</p>
    </div>
  );
}
