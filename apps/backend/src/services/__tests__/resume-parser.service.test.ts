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

  it('extracts JSON objects from mixed model output', () => {
    const payload = __resumeParserInternals.extractJsonPayload(
      'Here is the parsed output:\n```json\n{"current_role":"Engineer"}\n```'
    );

    expect(payload).toBe('{"current_role":"Engineer"}');
  });

  it('requires at least one meaningful parsed field', () => {
    expect(__resumeParserInternals.hasMeaningfulParsedData({
      current_role: null,
      current_company: null,
      years_experience: null,
      current_skills: [],
      industry: null,
      professional_function: null,
    })).toBe(false);

    expect(__resumeParserInternals.hasMeaningfulParsedData({
      current_role: 'Engineer',
      current_company: null,
      years_experience: null,
      current_skills: [],
      industry: null,
      professional_function: null,
    })).toBe(true);
  });
});
