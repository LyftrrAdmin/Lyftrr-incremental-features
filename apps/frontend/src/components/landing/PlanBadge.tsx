import type { PlanTier } from "@lyftrr/types";

interface PlanBadgeProps {
  planTier: PlanTier | undefined | null;
}

const TIER_LABELS: Record<string, string> = {
  discover:    "Discover",
  rise:        "Rise",
  accelerate:  "Accelerate",
};

export function PlanBadge({ planTier }: PlanBadgeProps) {
  if (!planTier) return null;

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-brand)]/10 px-3 py-1 text-xs font-semibold text-[var(--color-brand)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-brand)]" />
      {TIER_LABELS[planTier] ?? planTier} plan selected
    </span>
  );
}
