export type PathSource = 'curated' | 'ai';

export function pathSourceBadge(path: {
  source?: PathSource;
  catalogTrajectoryId?: string;
}): PathSource {
  if (path.source === 'ai') return 'ai';
  if (path.source === 'curated') return 'curated';
  if (path.source === undefined) {
    return path.catalogTrajectoryId ? 'curated' : 'ai';
  }
  const _exhaustive: never = path.source;
  return _exhaustive;
}

export function formatTimelineLabel(label: string | undefined): string {
  const raw = (label ?? '').trim();
  if (!raw) return '—';
  const sameYears = raw.match(/^(\d+)\s*-\s*\1\s+years?$/i);
  if (sameYears) {
    const n = Number(sameYears[1]);
    return n === 1 ? '1 year' : `${n} years`;
  }
  return raw;
}

export function formatSalaryLpa(salaryLpa: string | undefined): string {
  const raw = (salaryLpa ?? '').trim();
  if (!raw || raw === '—' || raw === '-') return '—';
  if (/lpa/i.test(raw)) {
    return raw.toLowerCase().startsWith('typ') ? raw : `Typ ${raw}`;
  }
  return `Typ ${raw} LPA`;
}

// AI-provided bands ("2-5K", "5-10K", ...) are INR amounts with no currency
// marker — prefix ₹ to match the convention used everywhere else money is
// shown (e.g. connect-lifter's `₹${n}K`).
export function formatLearningInvestment(label: string | undefined): string {
  const raw = (label ?? '').trim();
  if (!raw || raw === '—' || raw === '-') return '—';
  return raw.startsWith('₹') ? raw : `₹${raw}`;
}
