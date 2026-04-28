import { PlanBadge } from "../../components/landing/PlanBadge";
import type { PlanTier } from "@lyftrr/types";

interface UpgradePageProps {
  searchParams: Promise<{ plan?: string }>;
}

// Stub upgrade confirmation screen for Path B returning lower-tier users.
// Full billing flow implemented in spec 006.
export default async function UpgradePage({ searchParams }: UpgradePageProps) {
  const { plan } = await searchParams;
  const planTier = plan as PlanTier | undefined;

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-6 text-center">
        {planTier && (
          <div className="flex justify-center">
            <PlanBadge planTier={planTier} />
          </div>
        )}
        <div>
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-brand)]/10 text-2xl">
            ✨
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Complete your upgrade
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            {planTier
              ? `Activate your ${planTier.charAt(0).toUpperCase() + planTier.slice(1)} plan to unlock all features.`
              : "Activate your plan to unlock all features."}
          </p>
          <p className="mt-4 text-xs text-zinc-400">
            Full billing flow available in a future update.
          </p>
        </div>
      </div>
    </div>
  );
}
