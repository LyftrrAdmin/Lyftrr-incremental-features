'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { LifterStepData, ServiceOfferingInput } from '@lyftrr/types';

interface ServiceOfferingsStepProps {
  onComplete: (data: Partial<LifterStepData> & { service_offerings: ServiceOfferingInput[] }) => void;
  onBack: () => void;
  defaultValues?: Partial<LifterStepData>;
}

interface OfferingForm {
  title: string;
  category: string;
  duration_minutes: number;
  price_inr: number;
  description: string;
  delivery_format: string;
}

const CATEGORIES = [
  { value: 'resume_review', label: 'Resume Review' },
  { value: 'mock_interview', label: 'Mock Interview' },
  { value: 'career_guidance', label: 'Career Guidance' },
  { value: 'skill_coaching', label: 'Skill Coaching' },
  { value: 'networking', label: 'Networking' },
  { value: 'portfolio_review', label: 'Portfolio Review' },
  { value: 'salary_negotiation', label: 'Salary Negotiation' },
  { value: 'other', label: 'Other' },
];

const DELIVERY_FORMATS = [
  { value: 'video_call', label: 'Video Call' },
  { value: 'async_feedback', label: 'Async Feedback' },
  { value: 'chat', label: 'Chat' },
];

export function ServiceOfferingsStep({ onComplete, onBack, defaultValues }: ServiceOfferingsStepProps) {
  const [offerings, setOfferings] = useState<ServiceOfferingInput[]>([]);

  const { register, handleSubmit: handleAdd, reset, formState: { errors } } = useForm<OfferingForm>({
    defaultValues: { category: 'resume_review', delivery_format: 'video_call', duration_minutes: 30, price_inr: 0 },
  });

  function addOffering(data: OfferingForm) {
    setOfferings((prev) => [
      ...prev,
      {
        title: data.title,
        category: data.category as ServiceOfferingInput['category'],
        duration_minutes: Number(data.duration_minutes),
        price_inr: Number(data.price_inr),
        description: data.description,
        delivery_format: data.delivery_format as ServiceOfferingInput['delivery_format'],
      },
    ]);
    reset({ category: 'resume_review', delivery_format: 'video_call', duration_minutes: 30, price_inr: 0 });
  }

  function removeOffering(index: number) {
    setOfferings((prev) => prev.filter((_, i) => i !== index));
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Your service offerings</h1>
      <p className="text-sm text-text-secondary">Add at least one service you&apos;d like to offer Risers.</p>

      <form onSubmit={handleAdd(addOffering)} className="flex flex-col gap-3 p-4 rounded-card bg-card">
        <h2 className="font-semibold text-text-primary">New Offering</h2>

        <div className="flex flex-col gap-1">
          <label htmlFor="offering-title" className="text-sm font-medium text-text-primary">
            Offering Title <span className="text-red-500">*</span>
          </label>
          <input
            id="offering-title"
            type="text"
            maxLength={120}
            placeholder="e.g. Resume Review, Mock Interview"
            {...register('title', { required: true })}
            className="input"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="offering-description" className="text-sm font-medium text-text-primary">
            Description
          </label>
          <textarea
            id="offering-description"
            rows={2}
            maxLength={500}
            placeholder="Describe what you'll help with…"
            {...register('description', { required: true })}
            className="input resize-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="offering-duration" className="text-sm font-medium text-text-primary">
              Duration (min)
            </label>
            <select id="offering-duration" {...register('duration_minutes')} className="input">
              {[15, 30, 45, 60, 90].map((d) => (
                <option key={d} value={d}>{d} min</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="offering-price" className="text-sm font-medium text-text-primary">
              Price (₹)
            </label>
            <input
              id="offering-price"
              type="number"
              min={0}
              max={10000}
              {...register('price_inr', { valueAsNumber: true })}
              className="input"
            />
          </div>
        </div>

        <button type="submit" className="btn-secondary w-full">
          Add Offering
        </button>
      </form>

      {offerings.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Added Offerings</p>
          {offerings.map((offering, i) => (
            <div key={i} className="flex items-center justify-between p-3 rounded-card bg-card">
              <div>
                <p className="font-medium text-text-primary">{offering.title}</p>
                <p className="text-xs text-text-secondary">{offering.duration_minutes} min · ₹{offering.price_inr}</p>
              </div>
              <button
                type="button"
                onClick={() => removeOffering(i)}
                className="text-sm text-red-400 hover:text-red-600"
                aria-label="Remove"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className="btn-secondary flex-1">
          Back
        </button>
        <button
          type="button"
          disabled={offerings.length === 0}
          onClick={() => onComplete({ service_offerings: offerings })}
          className="btn-primary flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
    </div>
  );
}
