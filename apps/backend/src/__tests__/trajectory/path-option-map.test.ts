import { describe, expect, it } from 'vitest';
import { trajectoryPathOptionSchema } from '../../contracts/trajectory';
import type { trajectoryPathOptions } from '../../db/schema';
import {
  buildPathOptionsForSse,
  mapTrajectoryPathOptionRow,
} from '../../services/trajectory.service';

describe('mapTrajectoryPathOptionRow', () => {
  const baseRow: typeof trajectoryPathOptions.$inferSelect = {
    id: '11111111-1111-1111-1111-111111111111',
    user_id: '22222222-2222-2222-2222-222222222222',
    generation_id: '33333333-3333-3333-3333-333333333333',
    path_name: 'Leadership',
    match_score_pct: 88,
    is_best_match: true,
    roi_indicator: '2.5x',
    salary_lpa: '35-50',
    timeline_label: '2-3 years',
    skill_gap_count: 4,
    effort_level: 'medium',
    why_this_path: 'Because',
    is_selected: false,
    catalog_trajectory_id: null,
    data_confidence_score: null,
    source: null,
    start_level_id: null,
    target_level_id: null,
    created_at: new Date(),
  };

  it('includes catalogTrajectoryId when present on row', () => {
    const row = { ...baseRow, catalog_trajectory_id: 'traj_catalog_abc' };
    const dto = mapTrajectoryPathOptionRow(row);
    expect(dto.catalogTrajectoryId).toBe('traj_catalog_abc');
    expect(() => trajectoryPathOptionSchema.parse(dto)).not.toThrow();
  });

  it('omits catalogTrajectoryId when row has null', () => {
    const dto = mapTrajectoryPathOptionRow(baseRow);
    expect(dto.catalogTrajectoryId).toBeUndefined();
    expect(Object.hasOwn(dto, 'catalogTrajectoryId')).toBe(false);
    expect(() => trajectoryPathOptionSchema.parse(dto)).not.toThrow();
  });

  it('includes source when the row stored ai or curated', () => {
    const dto = mapTrajectoryPathOptionRow({ ...baseRow, source: 'ai' });
    expect(dto.source).toBe('ai');
    expect(() => trajectoryPathOptionSchema.parse(dto)).not.toThrow();
  });
});

describe('buildPathOptionsForSse', () => {
  it('includes catalogTrajectoryId when AI payload has it', () => {
    const inserted = [{ id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }];
    const pathPayloads = [
      {
        pathName: 'Track A',
        matchScorePct: 90,
        isBestMatch: true,
        roiIndicator: '2x',
        salaryLpa: '35-50',
        timelineLabel: '2y',
        skillGapCount: 2,
        effortLevel: 'high' as const,
        isSelected: false,
        catalogTrajectoryId: '  cat-from-ai ',
        source: 'ai' as const,
      },
    ];
    const out = buildPathOptionsForSse(
      inserted,
      pathPayloads,
      0,
      'gen_display',
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe(`path_${inserted[0]!.id.replace(/-/g, '')}`);
    expect(out[0]!.catalogTrajectoryId).toBe('cat-from-ai');
    expect(out[0]!.source).toBe('ai');
    expect(() => trajectoryPathOptionSchema.parse(out[0])).not.toThrow();
  });

  it('omits catalogTrajectoryId when not in payload', () => {
    const inserted = [{ id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }];
    const pathPayloads = [
      {
        pathName: 'Track B',
        matchScorePct: 80,
        isBestMatch: false,
        roiIndicator: '1x',
        salaryLpa: '30-40',
        timelineLabel: '3y',
        skillGapCount: 3,
        effortLevel: 'low' as const,
        isSelected: false,
      },
    ];
    const out = buildPathOptionsForSse(
      inserted,
      pathPayloads,
      0,
      'gen_display',
    );
    expect(out[0]!.catalogTrajectoryId).toBeUndefined();
    expect(() => trajectoryPathOptionSchema.parse(out[0])).not.toThrow();
  });
});
