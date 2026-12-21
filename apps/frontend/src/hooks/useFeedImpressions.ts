'use client';

import { useEffect, useRef, useCallback } from 'react';
import { recordImpressions } from '@/lib/feed-api';

/**
 * Tracks card impressions (>50% visible for >= 1s),
 * de-duplicates client-side, and batches writes to POST /api/feed/impressions
 */
export function useFeedImpressions() {
  const seenIdsRef = useRef<Set<string>>(new Set());
  const pendingBatchRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);

  const flushBatch = useCallback(async () => {
    if (pendingBatchRef.current.size === 0) return;
    const postIds = Array.from(pendingBatchRef.current).slice(0, 50);
    postIds.forEach((id) => pendingBatchRef.current.delete(id));

    try {
      await recordImpressions(postIds);
    } catch {
      // Non-blocking telemetry
    }
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      void flushBatch();
    }, 4000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushBatch();
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleVisibilityChange);
      void flushBatch();
    };
  }, [flushBatch]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const target = entry.target as HTMLElement;
          const postId = target.dataset.postId;
          if (!postId || seenIdsRef.current.has(postId)) return;

          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            // Start timer for 1s
            if (!timersRef.current.has(postId)) {
              const timer = setTimeout(() => {
                seenIdsRef.current.add(postId);
                pendingBatchRef.current.add(postId);
                timersRef.current.delete(postId);
              }, 1000);
              timersRef.current.set(postId, timer);
            }
          } else {
            // Cancel timer if it leaves view before 1s
            const timer = timersRef.current.get(postId);
            if (timer) {
              clearTimeout(timer);
              timersRef.current.delete(postId);
            }
          }
        });
      },
      { threshold: 0.5 },
    );

    return () => {
      observerRef.current?.disconnect();
      timersRef.current.forEach((t) => clearTimeout(t));
      timersRef.current.clear();
    };
  }, []);

  const registerCardRef = useCallback((element: HTMLElement | null, postId: string) => {
    if (!element || !observerRef.current) return;
    if (seenIdsRef.current.has(postId)) return;
    element.dataset.postId = postId;
    observerRef.current.observe(element);
  }, []);

  return { registerCardRef };
}
