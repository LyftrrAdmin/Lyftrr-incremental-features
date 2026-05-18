'use client';

import { useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import type { Plan } from '@/app/admin/plans/page';

interface PlansTableProps {
  plans: Plan[];
  onRefresh: () => Promise<void>;
  onNewVersion: (plan: Plan) => void;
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

export function PlansTable({ plans, onRefresh, onNewVersion }: PlansTableProps) {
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
      <div className="text-center py-16 text-text-secondary text-sm">
        No plans found. Create your first plan version.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-card border border-elevated">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-elevated text-text-secondary text-xs uppercase tracking-wider">
            <th className="text-left px-4 py-3 font-medium">Plan Name</th>
            <th className="text-left px-4 py-3 font-medium">Billing</th>
            <th className="text-left px-4 py-3 font-medium">Price</th>
            <th className="text-left px-4 py-3 font-medium">Sessions</th>
            <th className="text-left px-4 py-3 font-medium">Status</th>
            <th className="text-left px-4 py-3 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr
              key={plan.slug}
              className="border-b border-elevated hover:bg-elevated/50 transition-colors last:border-b-0"
            >
              {/* Plan Name */}
              <td className="px-4 py-3 text-text-primary">
                <span className="font-medium">{plan.display_name}</span>
                <span className="block text-text-muted text-xs mt-0.5">{plan.slug}</span>
              </td>

              {/* Billing */}
              <td className="px-4 py-3 text-text-primary">{formatBilling(plan)}</td>

              {/* Price */}
              <td className="px-4 py-3 text-text-primary">{formatPrice(plan)}</td>

              {/* Sessions */}
              <td className="px-4 py-3 text-text-primary">
                {plan.session_limit === null ? 'Unlimited' : plan.session_limit}
              </td>

              {/* Status */}
              <td className="px-4 py-3">
                <Badge variant={plan.is_active ? 'green' : 'gold'}>
                  {plan.is_active ? 'Active' : 'Inactive'}
                </Badge>
              </td>

              {/* Actions */}
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNewVersion(plan)}
                  >
                    New Version
                  </Button>
                  {plan.is_active && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-accent-red hover:text-accent-red"
                      loading={deactivatingSlug === plan.slug}
                      onClick={() => void handleDeactivate(plan)}
                    >
                      Deactivate
                    </Button>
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
