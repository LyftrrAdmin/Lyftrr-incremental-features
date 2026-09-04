'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { LifterStepData } from '@lyftrr/types';
import { LIFTER_MAX_SESSIONS_PER_WEEK_MIN, LIFTER_MAX_SESSIONS_PER_WEEK_MAX } from '@lyftrr/constants';

interface AvailabilityStepProps {
  onComplete: (data: Partial<LifterStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<LifterStepData>;
}

const DAYS: { value: string; label: string }[] = [
  { value: 'monday', label: 'Mon' },
  { value: 'tuesday', label: 'Tue' },
  { value: 'wednesday', label: 'Wed' },
  { value: 'thursday', label: 'Thu' },
  { value: 'friday', label: 'Fri' },
  { value: 'saturday', label: 'Sat' },
  { value: 'sunday', label: 'Sun' },
];

const COMMON_TIMEZONES = [
  'Asia/Kolkata', 'Asia/Singapore', 'Asia/Dubai', 'Europe/London',
  'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'UTC',
];

export function AvailabilityStep({ onComplete, onBack, defaultValues }: AvailabilityStepProps) {
  const [selectedDays, setSelectedDays] = useState<string[]>(
    defaultValues?.availability_blocks?.[0]?.days_of_week ?? [],
  );
  const { register, handleSubmit } = useForm({
    defaultValues: {
      timezone: defaultValues?.timezone ?? 'Asia/Kolkata',
      max_sessions_per_week: defaultValues?.max_sessions_per_week ?? 2,
    },
  });

  function toggleDay(day: string) {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Your availability</h1>
      <form
        onSubmit={handleSubmit((data) => onComplete({
          ...data,
          availability_blocks: selectedDays.length > 0
            ? [{ days_of_week: selectedDays, start_time: '09:00', end_time: '17:00' }]
            : [],
        }))}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Available Days</p>
          <div className="flex gap-2">
            {DAYS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => toggleDay(value)}
                className={`w-10 h-10 rounded-lg text-sm font-medium border transition-colors ${
                  selectedDays.includes(value)
                    ? 'bg-accent-cyan text-black border-accent-cyan'
                    : 'bg-card border-elevated text-text-secondary hover:border-accent-cyan'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="timezone" className="text-sm font-medium text-text-primary">
            Timezone
          </label>
          <select id="timezone" {...register('timezone')} className="input">
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="max_sessions_per_week" className="text-sm font-medium text-text-primary">
            Max Sessions per Week
          </label>
          <input
            id="max_sessions_per_week"
            type="number"
            min={LIFTER_MAX_SESSIONS_PER_WEEK_MIN}
            max={LIFTER_MAX_SESSIONS_PER_WEEK_MAX}
            {...register('max_sessions_per_week', {
              valueAsNumber: true,
              min: LIFTER_MAX_SESSIONS_PER_WEEK_MIN,
              max: LIFTER_MAX_SESSIONS_PER_WEEK_MAX,
            })}
            className="input"
          />
        </div>

        <div className="flex gap-3 mt-2">
          <button type="button" onClick={onBack} className="btn-secondary flex-1">
            Back
          </button>
          <button type="submit" className="btn-primary flex-1">
            Continue
          </button>
        </div>
      </form>
    </div>
  );
}
