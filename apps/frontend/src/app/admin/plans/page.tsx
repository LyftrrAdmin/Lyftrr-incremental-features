'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { PlansTable } from '@/components/admin/plans/PlansTable';
import { CreatePlanModal } from '@/components/admin/plans/CreatePlanModal';
import { PlanDetailModal } from '@/components/admin/plans/PlanDetailModal';
import { EditPlanModal } from '@/components/admin/plans/EditPlanModal';

export interface PlanGateFlags {
  lifterBooking: boolean;
  communityAccess: boolean;
  milestoneTracking: boolean;
  roiSummary: boolean;
  roadmapDetail: boolean;
  trajectoryDetail: boolean;
  trajectoryRefinement: boolean;
  pulseInsights: boolean;
}

export interface Plan {
  slug: string;
  display_name: string;
  price_inr: number;
  session_limit: number | null;
  /** Computed, read-only preview of the real pricing-page copy — derived
   * server-side from `gates`/quotas + `marketing_extras`. Not editable
   * directly; edit `gates` or `marketing_extras` instead and this updates. */
  features: string[];
  /** The only hand-typed pricing-page copy — bullets with no corresponding
   * `gates`/quota entry (e.g. a money-back guarantee). Editable. */
  marketing_extras: string[];
  gates: PlanGateFlags;
  refinement_limit: number | null;
  refinement_cooldown_days: number;
  pulse_insights_per_week: number | null;
  razorpay_plan_id: string | null;
  /** RC entitlement (e.g. 'rise') this plan maps to for mobile IAP — null until wired up. */
  revenuecat_entitlement_id: string | null;
  is_active: boolean;
  created_at: string;
  billing_period: 'monthly' | 'yearly' | 'free';
}

export default function PlansPage() {
  const { getToken } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [prefillPlan, setPrefillPlan] = useState<Plan | null>(null);
  const [detailPlan, setDetailPlan] = useState<Plan | null>(null);
  const [editPlan, setEditPlan] = useState<Plan | null>(null);
  const [purging, setPurging] = useState(false);
  const [purgeMessage, setPurgeMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/plans`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const { plans: data } = (await res.json()) as { plans: Plan[] };
      setPlans(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void fetchPlans();
  }, [fetchPlans]);

  function openNewPlanModal() {
    setPrefillPlan(null);
    setModalOpen(true);
  }

  function openModalWithPlan(plan: Plan) {
    setPrefillPlan(plan);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setPrefillPlan(null);
  }

  async function purgeCache() {
    setPurging(true);
    setPurgeMessage(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/plans/purge-cache`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      setPurgeMessage({ text: 'Cache purged — changes are live immediately.', isError: false });
    } catch (err) {
      setPurgeMessage({
        text: err instanceof Error ? err.message : 'Failed to purge cache.',
        isError: true,
      });
    } finally {
      setPurging(false);
      setTimeout(() => setPurgeMessage(null), 4000);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Plan Management</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            Manage subscription plans and pricing
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {purgeMessage && (
            <p
              className={`font-outfit text-xs ${
                purgeMessage.isError ? 'text-dash-badge-red' : 'text-dash-success-green'
              }`}
            >
              {purgeMessage.text}
            </p>
          )}
          <button
            type="button"
            onClick={() => void purgeCache()}
            disabled={purging}
            title="Clears the plan-features/pricing cache so any change (including a direct DB or seed-script edit) is live immediately instead of waiting out the 1-hour TTL."
            className="rounded-[10px] border border-dash-panel-border px-4 py-2.5 font-outfit text-sm font-medium text-dash-text-quiet transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {purging ? 'Purging…' : 'Purge Cache'}
          </button>
          <button
            type="button"
            onClick={openNewPlanModal}
            className="brand-gradient-bg rounded-[10px] px-5 py-2.5 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            New Plan Version
          </button>
        </div>
      </div>

      {loading && (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-[20px] bg-dash-panel-bg" />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="flex items-center justify-between rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
          <button
            type="button"
            onClick={() => void fetchPlans()}
            className="shrink-0 rounded-lg border border-dash-badge-red/40 px-3 py-1.5 font-outfit text-sm text-dash-badge-red transition-colors hover:bg-dash-badge-red/10"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && (
        <PlansTable
          plans={plans}
          onRefresh={fetchPlans}
          onNewVersion={openModalWithPlan}
          onView={setDetailPlan}
          onEdit={setEditPlan}
        />
      )}

      <CreatePlanModal open={modalOpen} onClose={closeModal} prefill={prefillPlan} onSuccess={fetchPlans} />
      <PlanDetailModal plan={detailPlan} onClose={() => setDetailPlan(null)} />
      <EditPlanModal plan={editPlan} onClose={() => setEditPlan(null)} onSuccess={fetchPlans} />
    </div>
  );
}
