import { describe, expect, it } from 'vitest';
import { __resumeParserInternals } from '../resume-parser.service';

describe('resume-parser.service internals', () => {
  it('detects supported resume formats', () => {
    expect(__resumeParserInternals.detectResumeFormat('resume.pdf', 'application/pdf')).toBe('pdf');
    expect(
      __resumeParserInternals.detectResumeFormat(
        'resume.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
    ).toBe('docx');
    expect(__resumeParserInternals.detectResumeFormat('resume.doc', 'application/msword')).toBeNull();
    expect(__resumeParserInternals.detectResumeFormat('resume.txt', 'text/plain')).toBeNull();
  });

  it('normalizes years of experience from common resume formats', () => {
    expect(__resumeParserInternals.normalizeYearsExperience('10+ years')).toBe(10);
    expect(__resumeParserInternals.normalizeYearsExperience('3-5 years')).toBe(4);
    expect(__resumeParserInternals.normalizeYearsExperience('7 years of experience')).toBe(7);
    expect(__resumeParserInternals.normalizeYearsExperience(6)).toBe(6);
    expect(__resumeParserInternals.normalizeYearsExperience('')).toBeNull();
  });

  it('maps and deduplicates resume skills to internal skill keys', () => {
    expect(
      __resumeParserInternals.normalizeSkillKeys(['TypeScript', 'React.js', 'Node JS', 'TypeScript', 'Unknown Skill'])
    ).toEqual(['typescript', 'react', 'nodejs']);
  });

  it('normalizes skill proficiency estimates, mapping labels to skill keys and clamping levels to 1-3', () => {
    expect(
      __resumeParserInternals.normalizeSkillProficiencyEstimates([
        { skill: 'TypeScript', level: 3 },
        { skill: 'React.js', level: 0 },
        { skill: 'Node JS', level: 5 },
        { skill: 'Unknown Skill', level: 2 },
      ]),
    ).toEqual({ typescript: 3, react: 1, nodejs: 3 });
  });

  it('drops a proficiency estimate whose skill label matches nothing in the catalog', () => {
    expect(
      __resumeParserInternals.normalizeSkillProficiencyEstimates([{ skill: 'Not A Real Skill', level: 2 }]),
    ).toEqual({});
  });

  it('uses warmed catalog skills beyond constants fallback', () => {
    __resumeParserInternals.initResumeSkillLookup([
      { key: 'typescript', label: 'TypeScript', category: 'technical', aliases: [] },
      { key: 'react', label: 'React', category: 'technical', aliases: [] },
      { key: 'nodejs', label: 'Node.js', category: 'technical', aliases: [] },
      { key: 'kubernetes', label: 'Kubernetes', category: 'technical', aliases: ['k8s'] },
    ]);

    expect(
      __resumeParserInternals.normalizeSkillKeys(['Kubernetes', 'k8s', 'Unknown Skill']),
    ).toEqual(['kubernetes']);
  });

  it('extracts JSON objects from mixed model output', () => {
    const payload = __resumeParserInternals.extractJsonPayload(
      'Here is the parsed output:\n```json\n{"current_role":"Engineer"}\n```'
    );

    expect(payload).toBe('{"current_role":"Engineer"}');
  });
});
