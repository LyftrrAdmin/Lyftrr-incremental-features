'use client';

import { useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import type { Plan } from '@/app/admin/plans/page';

interface PlansTableProps {
  plans: Plan[];
  onRefresh: () => Promise<void>;
  onNewVersion: (plan: Plan) => void;
  onView: (plan: Plan) => void;
  onEdit: (plan: Plan) => void;
}

function formatBilling(plan: Plan): string {
  if (plan.billing_period === 'free') return 'Free';
  if (plan.billing_period === 'monthly') return 'Monthly';
  return 'Yearly';
}

function formatPrice(plan: Plan): string {
  if (plan.billing_period === 'free') return 'Free';
  if (plan.billing_period === 'monthly') return `₹${plan.price_inr}/mo`;
  return `₹${plan.price_inr}/yr`;
}

export function PlansTable({ plans, onRefresh, onNewVersion, onView, onEdit }: PlansTableProps) {
  const { getToken } = useAuth();
  const [deactivatingSlug, setDeactivatingSlug] = useState<string | null>(null);

  async function handleDeactivate(plan: Plan) {
    const confirmed = window.confirm(
      `Deactivate "${plan.display_name}"? This cannot be undone without a new plan version.`,
    );
    if (!confirmed) return;

    setDeactivatingSlug(plan.slug);
    try {
      const token = await getToken();
      await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/plans/${plan.slug}/deactivate`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      await onRefresh();
    } finally {
      setDeactivatingSlug(null);
    }
  }

  if (plans.length === 0) {
    return (
      <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
        <p className="font-outfit text-sm text-dash-text-quiet">No plans found. Create your first plan version.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <table className="w-full border-collapse font-outfit text-sm">
        <thead>
          <tr className="border-b border-dash-card-divider text-left text-xs font-medium uppercase tracking-wider text-dash-text-quiet">
            <th className="px-6 py-4">Plan Name</th>
            <th className="px-6 py-4">Billing</th>
            <th className="px-6 py-4">Price</th>
            <th className="px-6 py-4">Sessions</th>
            <th className="px-6 py-4">Status</th>
            <th className="px-6 py-4">Actions</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr
              key={plan.slug}
              className="border-b border-dash-card-divider transition-colors last:border-b-0 hover:bg-white/[0.02]"
            >
              <td className="px-6 py-4 text-auth-text">
                <span className="font-medium">{plan.display_name}</span>
                <span className="mt-0.5 block text-xs text-dash-text-quiet">{plan.slug}</span>
              </td>
              <td className="px-6 py-4 text-dash-text-body">{formatBilling(plan)}</td>
              <td className="px-6 py-4 text-dash-text-body">{formatPrice(plan)}</td>
              <td className="px-6 py-4 text-dash-text-body">
                {plan.session_limit === null ? 'Unlimited' : plan.session_limit}
              </td>
              <td className="px-6 py-4">
                <span
                  className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium ${
                    plan.is_active
                      ? 'bg-dash-success-green/15 text-dash-success-green'
                      : 'bg-dash-badge-gold/15 text-dash-badge-gold'
                  }`}
                >
                  {plan.is_active ? 'Active' : 'Inactive'}
                </span>
              </td>
              <td className="px-6 py-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onView(plan)}
                    className="rounded-lg border border-dash-panel-border px-3 py-1.5 text-xs font-medium text-dash-text-quiet transition-colors hover:text-white"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(plan)}
                    className="rounded-lg bg-dash-view-profile-bg px-3 py-1.5 text-xs font-medium text-dash-view-profile-text transition-opacity hover:opacity-90"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onNewVersion(plan)}
                    className="rounded-lg border border-dash-panel-border px-3 py-1.5 text-xs font-medium text-dash-text-quiet transition-colors hover:text-white"
                  >
                    New Version
                  </button>
                  {plan.is_active && (
                    <button
                      type="button"
                      disabled={deactivatingSlug === plan.slug}
                      onClick={() => void handleDeactivate(plan)}
                      className="rounded-lg border border-dash-badge-red/40 px-3 py-1.5 text-xs font-medium text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:opacity-50"
                    >
                      {deactivatingSlug === plan.slug ? 'Working…' : 'Deactivate'}
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
