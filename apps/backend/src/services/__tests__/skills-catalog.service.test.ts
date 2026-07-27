import { describe, it, expect } from 'vitest';
import {
  buildSkillLookupFromCatalog,
  searchCatalog,
  type CatalogSkill,
} from '../skills-catalog.service';

const SAMPLE: CatalogSkill[] = [
  { key: 'react', label: 'React', category: 'technical', aliases: ['reactjs'] },
  { key: 'python', label: 'Python', category: 'technical', aliases: [] },
  { key: 'typescript', label: 'TypeScript', category: 'technical', aliases: ['ts'] },
  { key: 'team_leadership', label: 'Team Leadership', category: 'leadership', aliases: ['leadership'] },
];

describe('buildSkillLookupFromCatalog', () => {
  it('maps labels, keys, aliases, and global aliases to skill keys', () => {
    const catalog: CatalogSkill[] = [
      { key: 'kubernetes', label: 'Kubernetes', category: 'technical', aliases: ['k8s'] },
      { key: 'react', label: 'React', category: 'technical', aliases: [] },
    ];
    const lookup = buildSkillLookupFromCatalog(catalog);

    expect(lookup.get('kubernetes')).toBe('kubernetes');
    expect(lookup.get('k8s')).toBe('kubernetes');
    expect(lookup.get('reactjs')).toBe('react');
    expect(lookup.get('nodejs')).toBe('nodejs');
  });
});

describe('searchCatalog', () => {
  it('returns prefix matches ranked above substring matches', () => {
    const results = searchCatalog(SAMPLE, 're', 10);
    expect(results[0]?.key).toBe('react');
  });

  it('matches aliases', () => {
    const results = searchCatalog(SAMPLE, 'ts', 10);
    expect(results.some((r) => r.key === 'typescript')).toBe(true);
  });

  it('returns alphabetical slice when query is empty', () => {
    const results = searchCatalog(SAMPLE, '', 2);
    expect(results).toHaveLength(2);
    expect(results[0]!.label <= results[1]!.label).toBe(true);
  });

  it('respects limit', () => {
    const results = searchCatalog(SAMPLE, '', 1);
    expect(results).toHaveLength(1);
  });

  it('returns empty for unknown query', () => {
    const results = searchCatalog(SAMPLE, 'zzzzunknown', 10);
    expect(results).toHaveLength(0);
  });

  it('ignores a stray trailing comma leaked from the comma-to-tag input', () => {
    const results = searchCatalog(SAMPLE, 'Python,', 10);
    expect(results.some((r) => r.key === 'python')).toBe(true);
  });

  it('keeps internal spaces for multi-word matches', () => {
    const results = searchCatalog(SAMPLE, 'team leadership', 10);
    expect(results.some((r) => r.key === 'team_leadership')).toBe(true);
  });
});
