'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { recordArticleVisit } from '@/lib/feed-api';

export function ArticleVisitTracker({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const ref = searchParams.get('ref');
  const calledRef = useRef(false);

  useEffect(() => {
    if (ref && !calledRef.current) {
      calledRef.current = true;
      void recordArticleVisit(slug, ref);
    }
  }, [slug, ref]);

  return null;
}
