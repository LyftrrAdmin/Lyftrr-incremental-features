import { describe, expect, it } from 'vitest';
import { toAiProfileSnapshot } from '../trajectory.service';

describe('toAiProfileSnapshot', () => {
  it('forwards specialisation, career move, and salary-dip comfort', () => {
    const snap = toAiProfileSnapshot(
      {
        current_role: 'SDE-1',
        target_role: 'Staff Engineer',
        years_experience: '3-5',
        skills: ['python'],
        industry: 'Technology',
        career_ambition: 'Lead a platform team',
        target_timeline: '3 years',
        professional_function: 'Software Engineering',
        movement_type: 'grow_in_track',
        salary_dip_comfort: 'not_at_all',
        resolved_current_level_id: 'product_ic_eng.sde_1',
        resolved_target_level_id: 'product_ic_eng.sde_3',
        role_resolution_meta: {
          current: { inputHash: 'abc123' },
        },
      } as never,
      { python: 2 },
    );

    expect(snap.professional_function).toBe('Software Engineering');
    expect(snap.movement_type).toBe('grow_in_track');
    expect(snap.salary_dip_comfort).toBe('not_at_all');
    expect(snap.years_experience).toBe(4);
    expect(snap.skill_proficiency).toEqual({ python: 2 });
  });
});
