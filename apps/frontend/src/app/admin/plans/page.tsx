'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { PlansTable } from '@/components/admin/plans/PlansTable';
import { CreatePlanModal } from '@/components/admin/plans/CreatePlanModal';

export interface Plan {
  slug: string;
  display_name: string;
  price_inr: number;
  session_limit: number | null;
  features: string[];
  razorpay_plan_id: string | null;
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

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Plan Management</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            Manage subscription plans and pricing
          </p>
        </div>
        <button
          type="button"
          onClick={openNewPlanModal}
          className="brand-gradient-bg shrink-0 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90"
        >
          New Plan Version
        </button>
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
        <PlansTable plans={plans} onRefresh={fetchPlans} onNewVersion={openModalWithPlan} />
      )}

      <CreatePlanModal open={modalOpen} onClose={closeModal} prefill={prefillPlan} onSuccess={fetchPlans} />
    </div>
  );
}
