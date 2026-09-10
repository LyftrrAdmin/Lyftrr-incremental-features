'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Comparison UI lives as an overlay on /trajectory/detail. */
export default function ComparisonPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/trajectory/detail');
  }, [router]);

  return null;
}
