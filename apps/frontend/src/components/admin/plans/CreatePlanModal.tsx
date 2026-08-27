'use client';

import { useEffect, useState } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { Dialog, Transition, TransitionChild } from '@headlessui/react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import type { Plan } from '@/app/admin/plans/page';

interface Props {
  open: boolean;
  onClose: () => void;
  prefill?: Plan | null;
  onSuccess: () => Promise<void>;
}

interface FormValues {
  slug: string;
  display_name: string;
  description: string;
  amount: number;
  billing_period: 'monthly' | 'yearly';
  unlimited_sessions: boolean;
  session_limit: number;
  marketing_extras: { value: string }[];
}

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-1.5 block font-outfit text-sm text-dash-text-quiet';

export function CreatePlanModal({ open, onClose, prefill, onSuccess }: Props) {
  const { getToken } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      slug: '',
      display_name: '',
      description: '',
      amount: 0,
      billing_period: 'monthly',
      unlimited_sessions: false,
      session_limit: 1,
      marketing_extras: [],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'marketing_extras' });
  const unlimitedSessions = watch('unlimited_sessions');

  // Sync form when prefill changes
  useEffect(() => {
    if (open) {
      reset({
        slug: prefill?.slug ?? '',
        display_name: prefill?.display_name ?? '',
        description: '',
        amount: prefill?.price_inr ?? 0,
        billing_period:
          prefill?.billing_period === 'yearly' ? 'yearly' : 'monthly',
        unlimited_sessions: prefill?.session_limit === null,
        session_limit: prefill?.session_limit ?? 1,
        marketing_extras: (prefill?.marketing_extras ?? []).map((f) => ({ value: f })),
      });
      setSubmitError(null);
      setSuccessMsg(false);
    }
  }, [open, prefill, reset]);

  async function onSubmit(data: FormValues) {
    setSubmitError(null);
    try {
      const token = await getToken();
      const body = {
        slug: data.slug,
        name: data.display_name,
        description: data.description || undefined,
        amount_inr: data.amount,
        period: data.billing_period,
        session_limit: data.unlimited_sessions ? null : data.session_limit,
        marketing_extras: data.marketing_extras.map((f) => f.value).filter(Boolean),
      };

      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/plans`, {
        method: 'POST',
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

      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 2000);
      await onSuccess();
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  return (
    <Transition show={open} as="div">
      <Dialog onClose={onClose} className="relative z-50">
        {/* Backdrop */}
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

        {/* Panel */}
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
              <Dialog.Title className="mb-5 font-outfit text-xl font-semibold text-auth-text">
                {prefill ? `New Version of "${prefill.display_name}"` : 'Create Plan'}
              </Dialog.Title>

              {/* Success toast */}
              {successMsg && (
                <div className="mb-4 rounded-[10px] border border-dash-success-green/30 bg-dash-success-green/10 px-3.5 py-2.5 font-outfit text-sm text-dash-success-green">
                  Plan created successfully!
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} noValidate>
                <div className="space-y-4">
                  {/* Slug */}
                  <div>
                    <label htmlFor="slug" className={LABEL_CLASS}>
                      Slug <span className="text-dash-badge-red">*</span>
                    </label>
                    <input
                      id="slug"
                      type="text"
                      disabled={!!prefill}
                      placeholder="e.g. pro-monthly-v2"
                      className={INPUT_CLASS}
                      {...register('slug', { required: 'Slug is required' })}
                    />
                    {errors.slug && (
                      <p className="mt-1 font-outfit text-xs text-dash-badge-red">{errors.slug.message}</p>
                    )}
                  </div>

                  {/* Plan Name */}
                  <div>
                    <label htmlFor="display_name" className={LABEL_CLASS}>
                      Plan Name <span className="text-dash-badge-red">*</span>
                    </label>
                    <input
                      id="display_name"
                      type="text"
                      placeholder="e.g. Pro Monthly"
                      className={INPUT_CLASS}
                      {...register('display_name', { required: 'Plan name is required' })}
                    />
                    {errors.display_name && (
                      <p className="mt-1 font-outfit text-xs text-dash-badge-red">{errors.display_name.message}</p>
                    )}
                  </div>

                  {/* Description */}
                  <div>
                    <label htmlFor="description" className={LABEL_CLASS}>
                      Description
                    </label>
                    <input
                      id="description"
                      type="text"
                      placeholder="Optional short description"
                      className={INPUT_CLASS}
                      {...register('description')}
                    />
                  </div>

                  {/* Amount + Billing Period row */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="amount" className={LABEL_CLASS}>
                        Amount (₹) <span className="text-dash-badge-red">*</span>
                      </label>
                      <input
                        id="amount"
                        type="number"
                        min={0}
                        className={INPUT_CLASS}
                        {...register('amount', {
                          required: 'Amount is required',
                          min: { value: 0, message: 'Must be 0 or more' },
                          valueAsNumber: true,
                        })}
                      />
                      {errors.amount && (
                        <p className="mt-1 font-outfit text-xs text-dash-badge-red">{errors.amount.message}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="billing_period" className={LABEL_CLASS}>
                        Billing Period
                      </label>
                      <select
                        id="billing_period"
                        className={INPUT_CLASS}
                        {...register('billing_period')}
                      >
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </div>
                  </div>

                  {/* Session Limit */}
                  <div>
                    <label className={LABEL_CLASS}>Session Limit</label>
                    <div className="mb-2 flex items-center gap-3">
                      <input
                        id="unlimited_sessions"
                        type="checkbox"
                        className="h-4 w-4 rounded border-dash-input-border accent-brand-cyan"
                        {...register('unlimited_sessions')}
                      />
                      <label
                        htmlFor="unlimited_sessions"
                        className="cursor-pointer font-outfit text-sm text-dash-text-quiet"
                      >
                        Unlimited
                      </label>
                    </div>
                    <input
                      type="number"
                      min={1}
                      disabled={unlimitedSessions}
                      placeholder="Number of sessions"
                      className={INPUT_CLASS}
                      {...register('session_limit', {
                        valueAsNumber: true,
                        min: { value: 1, message: 'Must be at least 1' },
                      })}
                    />
                    {errors.session_limit && (
                      <p className="mt-1 font-outfit text-xs text-dash-badge-red">
                        {errors.session_limit.message}
                      </p>
                    )}
                  </div>

                  {/* Marketing extras — hand-typed copy with no gate/quota backing
                      (e.g. a guarantee). Gates aren't editable from this form; edit
                      them afterward via Edit on the created plan if needed. */}
                  <div>
                    <label className={LABEL_CLASS}>Marketing Extras</label>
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
                </div>

                {/* Submit error */}
                {submitError && (
                  <div className="mt-4 rounded-[10px] border border-dash-badge-red/30 bg-dash-badge-red/10 px-3.5 py-2.5 font-outfit text-sm text-dash-badge-red">
                    {submitError}
                  </div>
                )}

                {/* Actions */}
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
                    {isSubmitting ? 'Working…' : prefill ? 'Create New Version' : 'Create Plan'}
                  </button>
                </div>
              </form>
            </Dialog.Panel>
          </TransitionChild>
        </div>
      </Dialog>
    </Transition>
  );
}
