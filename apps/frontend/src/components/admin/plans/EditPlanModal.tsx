'use client';

import { useEffect, useState } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { Dialog, Transition, TransitionChild } from '@headlessui/react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import type { Plan, PlanGateFlags } from '@/app/admin/plans/page';

interface Props {
  plan: Plan | null;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

interface FormValues {
  display_name: string;
  is_active: boolean;
  unlimited_sessions: boolean;
  session_limit: number;
  marketing_extras: { value: string }[];
  gates: PlanGateFlags;
  unlimited_refinements: boolean;
  refinement_limit: number;
  refinement_cooldown_days: number;
  unlimited_pulse_insights: boolean;
  pulse_insights_per_week: number;
  revenuecat_entitlement_id: string;
}

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-1.5 block font-outfit text-sm text-dash-text-quiet';

const GATE_FIELDS: { key: keyof PlanGateFlags; label: string }[] = [
  { key: 'lifterBooking', label: 'Lifter booking' },
  { key: 'communityAccess', label: 'Community access' },
  { key: 'milestoneTracking', label: 'Milestone tracking' },
  { key: 'roiSummary', label: 'ROI summary' },
  { key: 'roadmapDetail', label: 'Roadmap detail' },
  { key: 'trajectoryDetail', label: 'Trajectory detail' },
  { key: 'trajectoryRefinement', label: 'Trajectory refinement' },
  { key: 'pulseInsights', label: 'Pulse insights' },
];

export function EditPlanModal({ plan, onClose, onSuccess }: Props) {
  const { getToken } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>();

  const { fields, append, remove } = useFieldArray({ control, name: 'marketing_extras' });
  const unlimitedSessions = watch('unlimited_sessions');
  const unlimitedRefinements = watch('unlimited_refinements');
  const unlimitedPulseInsights = watch('unlimited_pulse_insights');

  useEffect(() => {
    if (plan) {
      reset({
        display_name: plan.display_name,
        is_active: plan.is_active,
        unlimited_sessions: plan.session_limit === null,
        session_limit: plan.session_limit ?? 1,
        marketing_extras: plan.marketing_extras.map((f) => ({ value: f })),
        gates: plan.gates,
        unlimited_refinements: plan.refinement_limit === null,
        refinement_limit: plan.refinement_limit ?? 1,
        refinement_cooldown_days: plan.refinement_cooldown_days,
        unlimited_pulse_insights: plan.pulse_insights_per_week === null,
        pulse_insights_per_week: plan.pulse_insights_per_week ?? 1,
        revenuecat_entitlement_id: plan.revenuecat_entitlement_id ?? '',
      });
      setSubmitError(null);
    }
  }, [plan, reset]);

  async function onSubmit(data: FormValues) {
    if (!plan) return;
    setSubmitError(null);
    try {
      const token = await getToken();
      const body = {
        display_name: data.display_name,
        is_active: data.is_active,
        session_limit: data.unlimited_sessions ? null : data.session_limit,
        marketing_extras: data.marketing_extras.map((f) => f.value).filter(Boolean),
        gates: data.gates,
        refinement_limit: data.unlimited_refinements ? null : data.refinement_limit,
        refinement_cooldown_days: data.refinement_cooldown_days,
        pulse_insights_per_week: data.unlimited_pulse_insights ? null : data.pulse_insights_per_week,
        revenuecat_entitlement_id: data.revenuecat_entitlement_id.trim() || null,
      };

      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/plans/${plan.slug}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }

      await onSuccess();
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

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
                    Edit &quot;{plan.display_name}&quot;
                  </Dialog.Title>
                  <p className="mb-5 font-outfit text-xs text-dash-text-quiet">
                    Price and billing period are set by the Razorpay plan and can&apos;t be changed here — use
                    <span className="text-auth-text"> New Plan Version </span>
                    to create a new price point.
                  </p>

                  <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} noValidate>
                    <div className="space-y-4">
                      <div>
                        <label htmlFor="display_name" className={LABEL_CLASS}>
                          Plan Name
                        </label>
                        <input
                          id="display_name"
                          type="text"
                          className={INPUT_CLASS}
                          {...register('display_name', { required: 'Plan name is required' })}
                        />
                        {errors.display_name && (
                          <p className="mt-1 font-outfit text-xs text-dash-badge-red">
                            {errors.display_name.message}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <input
                          id="is_active"
                          type="checkbox"
                          className="h-4 w-4 rounded border-dash-input-border accent-brand-cyan"
                          {...register('is_active')}
                        />
                        <label htmlFor="is_active" className="cursor-pointer font-outfit text-sm text-dash-text-quiet">
                          Active (shown to users)
                        </label>
                      </div>

                      {/* Session limit */}
                      <div>
                        <label className={LABEL_CLASS}>Sessions/month</label>
                        <div className="mb-2 flex items-center gap-3">
                          <input
                            id="unlimited_sessions"
                            type="checkbox"
                            className="h-4 w-4 rounded border-dash-input-border accent-brand-cyan"
                            {...register('unlimited_sessions')}
                          />
                          <label htmlFor="unlimited_sessions" className="cursor-pointer font-outfit text-sm text-dash-text-quiet">
                            Unlimited
                          </label>
                        </div>
                        <input
                          type="number"
                          min={0}
                          disabled={unlimitedSessions}
                          className={INPUT_CLASS}
                          {...register('session_limit', { valueAsNumber: true, min: 0 })}
                        />
                      </div>

                      {/* Refinements */}
                      <div>
                        <label className={LABEL_CLASS}>Trajectory refinements</label>
                        <div className="mb-2 flex items-center gap-3">
                          <input
                            id="unlimited_refinements"
                            type="checkbox"
                            className="h-4 w-4 rounded border-dash-input-border accent-brand-cyan"
                            {...register('unlimited_refinements')}
                          />
                          <label htmlFor="unlimited_refinements" className="cursor-pointer font-outfit text-sm text-dash-text-quiet">
                            Unlimited
                          </label>
                        </div>
                        {/* Persistent labels, not just placeholders — a placeholder
                            disappears the moment the field has a real value (which
                            is always, once a plan is live), leaving two identical-
                            looking number boxes with no way to tell which is which. */}
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-1 block font-outfit text-xs text-dash-text-quiet">Limit</label>
                            <input
                              type="number"
                              min={0}
                              disabled={unlimitedRefinements}
                              className={INPUT_CLASS}
                              {...register('refinement_limit', { valueAsNumber: true, min: 0 })}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block font-outfit text-xs text-dash-text-quiet">Cooldown (days)</label>
                            <input
                              type="number"
                              min={0}
                              className={INPUT_CLASS}
                              {...register('refinement_cooldown_days', { valueAsNumber: true, min: 0 })}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Pulse insights */}
                      <div>
                        <label className={LABEL_CLASS}>Pulse insights/week</label>
                        <div className="mb-2 flex items-center gap-3">
                          <input
                            id="unlimited_pulse_insights"
                            type="checkbox"
                            className="h-4 w-4 rounded border-dash-input-border accent-brand-cyan"
                            {...register('unlimited_pulse_insights')}
                          />
                          <label htmlFor="unlimited_pulse_insights" className="cursor-pointer font-outfit text-sm text-dash-text-quiet">
                            Unlimited
                          </label>
                        </div>
                        <input
                          type="number"
                          min={0}
                          disabled={unlimitedPulseInsights}
                          className={INPUT_CLASS}
                          {...register('pulse_insights_per_week', { valueAsNumber: true, min: 0 })}
                        />
                      </div>

                      {/* Gates */}
                      <div>
                        <label className={LABEL_CLASS}>Gates</label>
                        <div className="grid grid-cols-2 gap-2.5">
                          {GATE_FIELDS.map(({ key, label }) => (
                            <div key={key} className="flex items-center gap-2.5">
                              <input
                                id={`gate-${key}`}
                                type="checkbox"
                                className="h-4 w-4 rounded border-dash-input-border accent-brand-cyan"
                                {...register(`gates.${key}`)}
                              />
                              <label
                                htmlFor={`gate-${key}`}
                                className="cursor-pointer font-outfit text-sm text-dash-text-quiet"
                              >
                                {label}
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Mobile IAP mapping — see
                          _command-center/docs/mobile-subscription-billing-backend-plan.md.
                          Purely our own DB field (unlike razorpay_plan_id above, RC has no
                          creation-time API call tied to this), so it's editable here directly. */}
                      <div>
                        <label htmlFor="revenuecat_entitlement_id" className={LABEL_CLASS}>
                          RevenueCat Entitlement ID (mobile IAP)
                        </label>
                        <input
                          id="revenuecat_entitlement_id"
                          type="text"
                          placeholder="e.g. rise"
                          className={INPUT_CLASS}
                          {...register('revenuecat_entitlement_id')}
                        />
                        <p className="mt-1 font-outfit text-xs text-dash-text-quiet">
                          Must match an Entitlement configured in the RevenueCat dashboard. Leave blank
                          if this plan isn&apos;t purchasable via mobile yet.
                        </p>
                      </div>

                      {/* Marketing extras — the only hand-typed pricing-page copy left;
                          everything else is derived from Gates/Quotas above. */}
                      <div>
                        <label className={LABEL_CLASS}>Marketing Extras</label>
                        <p className="mb-2 font-outfit text-xs text-dash-text-quiet">
                          Copy with no corresponding gate/quota (e.g. a guarantee). Everything derived
                          from Gates/Quotas is added automatically — see the live preview below.
                        </p>
                        <div className="space-y-2">
                          {fields.map((field, index) => (
                            <div key={field.id} className="flex items-center gap-2">
                              <input
                                type="text"
                                placeholder={`Extra ${index + 1}`}
                                className={INPUT_CLASS}
                                {...register(`marketing_extras.${index}.value`)}
                              />
                              <button
                                type="button"
                                onClick={() => remove(index)}
                                className="shrink-0 text-lg leading-none text-dash-text-quiet transition-colors hover:text-dash-badge-red"
                                aria-label="Remove extra"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => append({ value: '' })}
                          className="brand-gradient-text mt-2 font-outfit text-sm transition-opacity hover:opacity-80"
                        >
                          + Add marketing extra
                        </button>
                      </div>

                      {/* Live preview — as-of-last-save; toggling Gates above updates it
                          only after Save Changes, since the preview comes from the server. */}
                      <div>
                        <label className={LABEL_CLASS}>Live Pricing-Page Copy (as of last save)</label>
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
                    </div>

                    {submitError && (
                      <div className="mt-4 rounded-[10px] border border-dash-badge-red/30 bg-dash-badge-red/10 px-3.5 py-2.5 font-outfit text-sm text-dash-badge-red">
                        {submitError}
                      </div>
                    )}

                    <div className="mt-6 flex items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-[10px] px-5 py-2.5 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="brand-gradient-bg rounded-[10px] px-5 py-2.5 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {isSubmitting ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </Dialog.Panel>
          </TransitionChild>
        </div>
      </Dialog>
    </Transition>
  );
}
