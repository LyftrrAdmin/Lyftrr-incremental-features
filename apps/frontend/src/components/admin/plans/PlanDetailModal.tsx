'use client';

import { Dialog, Transition, TransitionChild } from '@headlessui/react';
import type { Plan } from '@/app/admin/plans/page';

interface Props {
  plan: Plan | null;
  onClose: () => void;
}

const GATE_LABELS: Record<keyof Plan['gates'], string> = {
  lifterBooking: 'Lifter booking',
  communityAccess: 'Community access',
  milestoneTracking: 'Milestone tracking',
  roiSummary: 'ROI summary',
  roadmapDetail: 'Roadmap detail',
  trajectoryDetail: 'Trajectory detail',
  trajectoryRefinement: 'Trajectory refinement',
  pulseInsights: 'Pulse insights',
};

function formatQuota(value: number | null): string {
  return value === null ? 'Unlimited' : String(value);
}

export function PlanDetailModal({ plan, onClose }: Props) {
  return (
    <Transition show={!!plan} as="div">
      <Dialog onClose={onClose} className="relative z-50">
        <TransitionChild
          enter="transition ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="transition ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" />
        </TransitionChild>

        <div className="fixed inset-0 flex items-center justify-center p-4">
          <TransitionChild
            enter="transition ease-out duration-200"
            enterFrom="opacity-0 scale-95"
            enterTo="opacity-100 scale-100"
            leave="transition ease-in duration-150"
            leaveFrom="opacity-100 scale-100"
            leaveTo="opacity-0 scale-95"
          >
            <Dialog.Panel className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
              {plan && (
                <>
                  <Dialog.Title className="mb-1 font-outfit text-xl font-semibold text-auth-text">
                    {plan.display_name}
                  </Dialog.Title>
                  <p className="mb-5 font-outfit text-xs text-dash-text-quiet">{plan.slug}</p>

                  <div className="space-y-5">
                    <div>
                      <h3 className="mb-2 font-outfit text-sm font-medium text-dash-text-quiet">
                        Live pricing-page copy
                      </h3>
                      <p className="mb-2 font-outfit text-xs text-dash-text-quiet">
                        Computed from Gates + Quotas below, plus Marketing Extras — not directly editable.
                      </p>
                      {plan.features.length > 0 ? (
                        <ul className="list-inside list-disc space-y-1 font-outfit text-sm text-auth-text">
                          {plan.features.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-outfit text-sm text-dash-text-quiet">No feature bullets set.</p>
                      )}
                    </div>

                    <div>
                      <h3 className="mb-2 font-outfit text-sm font-medium text-dash-text-quiet">
                        Marketing Extras
                      </h3>
                      <p className="mb-2 font-outfit text-xs text-dash-text-quiet">
                        Hand-authored copy with no corresponding gate/quota (e.g. a guarantee) — the only
                        editable part of the pricing-page copy.
                      </p>
                      {plan.marketing_extras.length > 0 ? (
                        <ul className="list-inside list-disc space-y-1 font-outfit text-sm text-auth-text">
                          {plan.marketing_extras.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-outfit text-sm text-dash-text-quiet">None set.</p>
                      )}
                    </div>

                    <div>
                      <h3 className="mb-2 font-outfit text-sm font-medium text-dash-text-quiet">Gates</h3>
                      <div className="grid grid-cols-2 gap-2">
                        {Object.entries(plan.gates).map(([key, value]) => (
                          <div key={key} className="flex items-center gap-2 font-outfit text-sm">
                            <span
                              className={`inline-flex h-2 w-2 shrink-0 rounded-full ${
                                value ? 'bg-dash-success-green' : 'bg-dash-text-quiet/40'
                              }`}
                            />
                            <span className="text-auth-text">
                              {GATE_LABELS[key as keyof Plan['gates']]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2 font-outfit text-sm font-medium text-dash-text-quiet">Quotas</h3>
                      <dl className="grid grid-cols-2 gap-y-1.5 font-outfit text-sm">
                        <dt className="text-dash-text-quiet">Sessions/month</dt>
                        <dd className="text-auth-text">{formatQuota(plan.session_limit)}</dd>
                        <dt className="text-dash-text-quiet">Refinements</dt>
                        <dd className="text-auth-text">{formatQuota(plan.refinement_limit)}</dd>
                        <dt className="text-dash-text-quiet">Refinement cooldown</dt>
                        <dd className="text-auth-text">{plan.refinement_cooldown_days} days</dd>
                        <dt className="text-dash-text-quiet">Pulse insights/week</dt>
                        <dd className="text-auth-text">{formatQuota(plan.pulse_insights_per_week)}</dd>
                      </dl>
                    </div>

                    <div>
                      <h3 className="mb-2 font-outfit text-sm font-medium text-dash-text-quiet">Billing</h3>
                      <dl className="grid grid-cols-2 gap-y-1.5 font-outfit text-sm">
                        <dt className="text-dash-text-quiet">Razorpay plan ID</dt>
                        <dd className="text-auth-text">{plan.razorpay_plan_id ?? '—'}</dd>
                        <dt className="text-dash-text-quiet">Created</dt>
                        <dd className="text-auth-text">{new Date(plan.created_at).toLocaleDateString()}</dd>
                      </dl>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-[10px] px-5 py-2.5 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </Dialog.Panel>
          </TransitionChild>
        </div>
      </Dialog>
    </Transition>
  );
}
