'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { Button } from '@/components/ui/Button';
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
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Plan Management</h1>
          <p className="text-sm text-text-secondary mt-1">
            Manage subscription plans and pricing
          </p>
        </div>
        <Button variant="primary" size="md" onClick={openNewPlanModal}>
          New Plan Version
        </Button>
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-md bg-elevated animate-pulse" />
          ))}
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-5 py-4 flex items-center justify-between">
          <p className="text-sm text-accent-red">{error}</p>
          <Button variant="secondary" size="sm" onClick={() => void fetchPlans()}>
            Retry
          </Button>
        </div>
      )}

      {/* Table */}
      {!loading && !error && (
        <PlansTable
          plans={plans}
          onRefresh={fetchPlans}
          onNewVersion={openModalWithPlan}
        />
      )}

      {/* Modal */}
      <CreatePlanModal
        open={modalOpen}
        onClose={closeModal}
        prefill={prefillPlan}
        onSuccess={fetchPlans}
      />
    </div>
  );
}
