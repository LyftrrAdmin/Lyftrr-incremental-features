'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import type { DashboardPlan } from '@/lib/dashboard';

/**
 * App-wide "what plan is the current user on" status, backed by the lightweight
 * `GET /api/users/me` endpoint (NOT `fetchDashboard()` — that pulls the full
 * dashboard payload and is far heavier than this needs).
 *
 * Mounted once near the root (see app/layout.tsx) so any component can read the
 * current plan via `usePlan()` without each one re-fetching it, and so a plan
 * change (e.g. after a successful upgrade on settings-subscription) can be
 * broadcast to every consumer at once via `refresh()`.
 */
export interface PlanContextValue {
  plan: DashboardPlan | null;
  isAccelerate: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
}

const PlanContext = createContext<PlanContextValue | null>(null);

interface UsersMeResponse {
  user: { plan: DashboardPlan };
}

export function PlanProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const [plan, setPlan] = useState<DashboardPlan | null>(null);
  const [loading, setLoading] = useState(true);
  // Guards against a stale in-flight response (e.g. from a sign-out racing a
  // fetch) clobbering state after a newer request has already resolved.
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (!isSignedIn) {
      setPlan(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me`);
      if (requestId !== requestIdRef.current) return;
      if (res.status === 401 || !res.ok) {
        setPlan(null);
        return;
      }
      const data = (await res.json()) as UsersMeResponse;
      setPlan(data.user.plan);
    } catch {
      if (requestId === requestIdRef.current) setPlan(null);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;
    void load();
  }, [isLoaded, load]);

  const value = useMemo<PlanContextValue>(
    () => ({
      plan,
      isAccelerate: plan === 'accelerate',
      // Still loading until Clerk itself has resolved auth state, in addition
      // to our own fetch — otherwise a not-yet-loaded unauthenticated user
      // would briefly read as loading:false/plan:null indistinguishably from
      // "confirmed logged out", which is what we actually want, so this is
      // just belt-and-suspenders against a flash of stale state.
      loading: !isLoaded || loading,
      refresh: load,
    }),
    [plan, loading, isLoaded, load],
  );

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) {
    throw new Error('usePlan() must be used within a PlanProvider');
  }
  return ctx;
}
