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

export function formatSalaryLpa(salaryLpa: string | undefined): string {
  const raw = (salaryLpa ?? '').trim();
  if (!raw || raw === '—' || raw === '-') return '—';
  if (/lpa/i.test(raw)) {
    return raw.toLowerCase().startsWith('typ') ? raw : `Typ ${raw}`;
  }
  return `Typ ${raw} LPA`;
}
