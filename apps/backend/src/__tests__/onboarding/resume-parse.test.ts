import { beforeEach, describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const {
  mockVerifyToken,
  mockParseResumeFile,
  mockRequireConsent,
  mockGetDb,
  MockResumeParseInputError,
} = vi.hoisted(() => {
  class MockResumeParseInputError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'ResumeParseInputError';
    }
  }

  return {
    mockVerifyToken: vi.fn(),
    mockParseResumeFile: vi.fn(),
    mockRequireConsent: vi.fn().mockResolvedValue(undefined),
    mockGetDb: vi.fn(),
    MockResumeParseInputError,
  };
});

vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
}));

vi.mock('../../services/resume-parser.service', () => ({
  parseResumeFile: mockParseResumeFile,
  ResumeParseInputError: MockResumeParseInputError,
  ResumeParseUnavailableError: class ResumeParseUnavailableError extends Error {},
}));

vi.mock('../../services/onboarding.service', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/onboarding.service')>();
  return {
    ...original,
    requireConsent: mockRequireConsent,
  };
});

vi.mock('../../db', () => ({
  getDb: mockGetDb,
  schema: {
    users: { id: 'id', clerk_id: 'clerk_id' },
    profiles: { user_id: 'user_id' },
  },
}));

import { onboardingRouter } from '../../routes/onboarding';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/onboarding', onboardingRouter);
  return app;
}

function makeUserLookupDb(userRow = { id: 'db-user-1' } as { id: string } | null) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(userRow ? [userRow] : []),
        }),
      }),
    }),
  };
}

function makeUserLookupDbWithInsert(userRow = { id: 'db-user-1' } as { id: string } | null) {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
  const insert = vi.fn().mockReturnValue({ values });
  return { ...makeUserLookupDb(userRow), insert, _values: values, _onConflictDoUpdate: onConflictDoUpdate };
}

describe('POST /api/onboarding/parse-resume', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyToken.mockResolvedValue({ sub: 'clerk-user-1' });
    mockRequireConsent.mockResolvedValue(undefined);
    mockGetDb.mockReturnValue(makeUserLookupDb());
    mockParseResumeFile.mockResolvedValue({
      current_role: 'Software Engineer',
      current_company: 'Acme Corp',
      years_experience: 6,
      current_skills: ['typescript', 'react', 'nodejs'],
      industry: 'Technology',
      professional_function: 'Engineering',
      resume_parsed: true,
    });
  });

  it('returns the parsed onboarding fields and legacy aliases', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .set('authorization', 'Bearer test-token')
      .attach('resume', Buffer.from('%PDF-1.4 fake resume'), 'resume.pdf');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      current_role: 'Software Engineer',
      current_company: 'Acme Corp',
      years_experience: 6,
      current_skills: ['typescript', 'react', 'nodejs'],
      industry: 'Technology',
      professional_function: 'Engineering',
      resume_parsed: true,
      role: 'Software Engineer',
      company: 'Acme Corp',
      skills: ['typescript', 'react', 'nodejs'],
    });
    expect(mockParseResumeFile).toHaveBeenCalledWith(expect.objectContaining({
      filename: 'resume.pdf',
      mimeType: 'application/pdf',
    }));
  });

  it('persists resume-derived skill proficiency estimates as pending, not to user_skills', async () => {
    const db = makeUserLookupDbWithInsert();
    mockGetDb.mockReturnValue(db);
    mockParseResumeFile.mockResolvedValue({
      current_role: 'Software Engineer',
      current_company: 'Acme Corp',
      years_experience: 6,
      current_skills: ['typescript', 'react', 'nodejs'],
      industry: 'Technology',
      professional_function: 'Engineering',
      skill_proficiency_estimates: { typescript: 3, react: 2 },
      resume_parsed: true,
    });

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .set('authorization', 'Bearer test-token')
      .attach('resume', Buffer.from('%PDF-1.4 fake resume'), 'resume.pdf');

    expect(res.status).toBe(200);
    expect(db.insert).toHaveBeenCalledWith({ user_id: 'user_id' });
    expect(db._values).toHaveBeenCalledWith({
      user_id: 'db-user-1',
      resume_skill_estimates: { typescript: 3, react: 2 },
    });
    expect(db._onConflictDoUpdate).toHaveBeenCalledWith({
      target: 'user_id',
      set: { resume_skill_estimates: { typescript: 3, react: 2 } },
    });
  });

  it('does not touch the db when the resume has no skill proficiency estimates', async () => {
    const db = makeUserLookupDbWithInsert();
    mockGetDb.mockReturnValue(db);

    const app = buildApp();
    await request(app)
      .post('/api/onboarding/parse-resume')
      .set('authorization', 'Bearer test-token')
      .attach('resume', Buffer.from('%PDF-1.4 fake resume'), 'resume.pdf');

    expect(db.insert).not.toHaveBeenCalled();
  });

  it('returns 401 when authorization header is missing', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .attach('resume', Buffer.from('%PDF-1.4 fake resume'), 'resume.pdf');

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: 'unauthorized' });
    expect(mockParseResumeFile).not.toHaveBeenCalled();
  });

  it('returns 403 when onboarding consent is missing', async () => {
    const { ConsentRequiredError } = await import('../../services/onboarding.service');
    mockRequireConsent.mockRejectedValueOnce(new ConsentRequiredError('db-user-1', 'onboarding'));

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .set('authorization', 'Bearer test-token')
      .attach('resume', Buffer.from('%PDF-1.4 fake resume'), 'resume.pdf');

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, error: 'consent_required' });
    expect(mockParseResumeFile).not.toHaveBeenCalled();
  });

  it('returns 400 when no resume file is attached', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .set('authorization', 'Bearer test-token');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, error: 'resume_file_required' });
    expect(mockParseResumeFile).not.toHaveBeenCalled();
  });

  it('returns 422 for unsupported or invalid resume input', async () => {
    mockParseResumeFile.mockRejectedValueOnce(new MockResumeParseInputError('Only PDF and DOCX resumes are supported.'));

    const app = buildApp();
    const res = await request(app)
      .post('/api/onboarding/parse-resume')
      .set('authorization', 'Bearer test-token')
      .attach('resume', Buffer.from('plain-text'), 'resume.txt');

    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      success: false,
      error: 'resume_parse_input_error',
      message: 'Only PDF and DOCX resumes are supported.',
    });
  });
});
