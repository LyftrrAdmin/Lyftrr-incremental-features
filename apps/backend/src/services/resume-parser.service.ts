import path from 'path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { VertexAI, SchemaType, type ResponseSchema } from '@google-cloud/vertexai';
import { SKILLS } from '@lyftrr/constants';
import { z } from 'zod';
import {
  buildSkillLookupFromCatalog,
  normalizeLookupToken,
  type CatalogSkill,
} from './skills-catalog.service';

type ResumeFormat = 'pdf' | 'docx';

const DOCX_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_RESUME_TEXT_CHARS = 40_000;
const MIN_EXTRACTED_TEXT_CHARS = 20;
const VERTEX_TIMEOUT_MS = 20_000;
const DEFAULT_VERTEX_LOCATION = process.env['VERTEX_AI_LOCATION'] ?? 'us-central1';
const DEFAULT_VERTEX_MODEL = process.env['VERTEX_AI_MODEL'] ?? 'gemini-2.0-flash-001';

const VERTEX_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  required: [
    'current_role',
    'current_company',
    'years_experience',
    'current_skills',
    'industry',
    'professional_function',
    'skill_proficiency_estimates',
  ],
  properties: {
    current_role: {
      type: SchemaType.STRING,
      nullable: true,
      description: 'Current job title or most recent role from the resume.',
    },
    current_company: {
      type: SchemaType.STRING,
      nullable: true,
      description: 'Current or most recent company/employer from the resume.',
    },
    years_experience: {
      type: SchemaType.INTEGER,
      nullable: true,
      description: 'Whole-number estimate of total years of professional experience.',
    },
    current_skills: {
      type: SchemaType.ARRAY,
      description: 'Concise list of skills explicitly supported by the resume.',
      items: {
        type: SchemaType.STRING,
      },
    },
    industry: {
      type: SchemaType.STRING,
      nullable: true,
      description: 'Primary industry inferred from the resume, if clearly supported.',
    },
    professional_function: {
      type: SchemaType.STRING,
      nullable: true,
      description: 'Primary professional function inferred from the resume, if clearly supported.',
    },
    skill_proficiency_estimates: {
      type: SchemaType.ARRAY,
      description:
        'One entry per item in current_skills, estimating BARS proficiency from resume evidence.',
      items: {
        type: SchemaType.OBJECT,
        required: ['skill', 'level'],
        properties: {
          skill: {
            type: SchemaType.STRING,
            description: 'Must exactly match one of the strings in current_skills.',
          },
          level: {
            type: SchemaType.INTEGER,
            description: '1 = entry, 2 = intermediate, 3 = advanced.',
          },
        },
      },
    },
  },
};

const VertexResumeParseSchema = z.object({
  current_role: z.union([z.string(), z.number()]).nullable().optional(),
  current_company: z.union([z.string(), z.number()]).nullable().optional(),
  years_experience: z.union([z.string(), z.number()]).nullable().optional(),
  current_skills: z.array(z.union([z.string(), z.number()])).optional().default([]),
  industry: z.union([z.string(), z.number()]).nullable().optional(),
  professional_function: z.union([z.string(), z.number()]).nullable().optional(),
  skill_proficiency_estimates: z
    .array(z.object({ skill: z.union([z.string(), z.number()]), level: z.union([z.string(), z.number()]) }))
    .optional()
    .default([]),
}).passthrough();

export interface ResumeUploadInput {
  buffer: Buffer;
  filename?: string;
  mimeType?: string;
}

export interface ResumeParseResult {
  current_role: string | null;
  current_company: string | null;
  years_experience: number | null;
  current_skills: string[];
  industry: string | null;
  professional_function: string | null;
  /** skillKey -> AI-estimated BARS level (1-3), grounded in resume evidence. */
  skill_proficiency_estimates: Record<string, number>;
  resume_parsed: true;
}

type NormalizedResumeFields = Omit<ResumeParseResult, 'resume_parsed'>;

export class ResumeParseInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResumeParseInputError';
  }
}

export class ResumeParseUnavailableError extends Error {
  readonly details?: Record<string, unknown>;

  constructor(message: string, cause?: unknown, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ResumeParseUnavailableError';
    this.details = details;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

let cachedVertexModel:
  | ReturnType<VertexAI['getGenerativeModel']>
  | null = null;

let catalogSkillLookup: Map<string, string> | null = null;

/** Call after skills catalog is warmed (API boot or seed). */
export function initResumeSkillLookup(catalog: CatalogSkill[]): void {
  catalogSkillLookup = buildSkillLookupFromCatalog(catalog);
}

function buildConstantsFallbackCatalog(): CatalogSkill[] {
  return Object.entries(SKILLS).map(([key, meta]) => ({
    key,
    label: meta.label,
    category: meta.category,
    aliases: [] as string[],
  }));
}

function getSkillLookup(): Map<string, string> {
  if (catalogSkillLookup) return catalogSkillLookup;
  return buildSkillLookupFromCatalog(buildConstantsFallbackCatalog());
}

function detectResumeFormat(filename = 'resume', mimeType?: string): ResumeFormat | null {
  const extension = path.extname(filename).toLowerCase();

  if (extension === '.pdf' || mimeType === 'application/pdf') return 'pdf';
  if (extension === '.docx' || (mimeType ? DOCX_MIME_TYPES.has(mimeType) : false)) return 'docx';

  return null;
}

function normalizeOptionalText(value: unknown, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value) : null;
  if (!raw) return null;
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLength);
}

function normalizeYearsExperience(value: unknown): number | null {
  if (value === null || value === undefined) return null;

  if (typeof value === 'number' && Number.isFinite(value)) {
    const rounded = Math.round(value);
    return rounded >= 0 && rounded <= 60 ? rounded : null;
  }

  if (typeof value !== 'string') return null;

  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;

  const rangeMatch = normalized.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*(?:years?|yrs?)/);
  if (rangeMatch) {
    const lower = Number.parseInt(rangeMatch[1], 10);
    const upper = Number.parseInt(rangeMatch[2], 10);
    if (Number.isFinite(lower) && Number.isFinite(upper) && lower >= 0 && upper <= 60) {
      return Math.round((lower + upper) / 2);
    }
  }

  const plusMatch = normalized.match(/(\d+)\s*\+\s*(?:years?|yrs?)/);
  if (plusMatch) {
    const parsed = Number.parseInt(plusMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 60) return parsed;
  }

  const labeledMatch = normalized.match(/(\d+)\s*(?:years?|yrs?)/);
  if (labeledMatch) {
    const parsed = Number.parseInt(labeledMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 60) return parsed;
  }

  const matches = normalized.match(/\d+/g)?.map((match) => Number.parseInt(match, 10))
    .filter((match) => Number.isFinite(match) && match >= 0 && match <= 60);
  if (!matches || matches.length === 0) return null;

  return matches[0] ?? null;
}

function normalizeSkillKeys(skills: Array<string | number>): string[] {
  const deduped = new Set<string>();

  for (const skill of skills) {
    const skillLabel = String(skill).trim();
    if (!skillLabel) continue;
    const skillKey = getSkillLookup().get(normalizeLookupToken(skillLabel));
    if (skillKey) {
      deduped.add(skillKey);
    }
  }

  return Array.from(deduped).slice(0, 12);
}

function normalizeSkillProficiencyEstimates(
  estimates: Array<{ skill: string | number; level: string | number }>,
): Record<string, number> {
  const result: Record<string, number> = {};

  for (const { skill, level } of estimates) {
    const skillLabel = String(skill).trim();
    if (!skillLabel) continue;
    const skillKey = getSkillLookup().get(normalizeLookupToken(skillLabel));
    if (!skillKey) continue;

    const parsedLevel = typeof level === 'number' ? level : Number.parseInt(level, 10);
    if (!Number.isFinite(parsedLevel)) continue;
    result[skillKey] = Math.min(3, Math.max(1, Math.round(parsedLevel)));
  }

  return result;
}

function sanitizeResumeText(value: string): string {
  return value
    .replace(/\u0000/g, ' ')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_RESUME_TEXT_CHARS);
}

function extractJsonPayload(responseText: string): string {
  const trimmed = responseText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]?.trim()) return fencedMatch[1].trim();

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

function summarizeUnknownError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) {
    return { raw: String(error) };
  }

  const typedError = error as Error & {
    code?: string | number;
    status?: number;
    statusText?: string;
    details?: unknown;
    errors?: unknown;
  };

  return {
    name: typedError.name,
    message: typedError.message,
    code: typedError.code,
    status: typedError.status,
    statusText: typedError.statusText,
    details: typedError.details,
    errors: typedError.errors,
  };
}

function getVertexModel() {
  if (cachedVertexModel) return cachedVertexModel;

  const vertex = new VertexAI({
    project: process.env['VERTEX_AI_PROJECT_ID'] ?? process.env['GOOGLE_CLOUD_PROJECT'],
    location: DEFAULT_VERTEX_LOCATION,
  });

  cachedVertexModel = vertex.getGenerativeModel({
    model: DEFAULT_VERTEX_MODEL,
    generationConfig: {
      // Small non-zero temperature: at 0, gemini-2.0-flash occasionally enters
      // a degenerate repetition loop on structured output and hits MAX_TOKENS.
      temperature: 0.1,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      responseSchema: VERTEX_RESPONSE_SCHEMA,
    },
    systemInstruction: `You extract onboarding fields from resume text.
Return only JSON that matches the schema.
Do not invent facts.
If a value is not clearly supported, return null or [].

Tie-breaking rules (to make output stable across runs):
- current_role / current_company: prefer the most recent paid or full-time formal role. If the candidate is currently a full-time student with no paid employment, set current_role to "Student" and current_company to the education institution. Volunteer, part-time, club, or unpaid roles only count when there is no paid employment.
- years_experience: count only paid, professional, full-time-equivalent work. Volunteering, part-time student jobs, internships, and unpaid roles do not count. If unsure, return 0.
- industry: use a single canonical name without subcategories or ampersands (e.g., "Sports", not "Sports & Recreation"; "Healthcare", not "Healthcare & Wellness").
- professional_function: use a single canonical name (e.g., "Customer Service", "Software Engineering", "Marketing").

Output limits:
- Return at most 12 skills.
- Keep each text field under 80 characters.
- Only include skills explicitly evidenced in the resume.

skill_proficiency_estimates: for every skill in current_skills, estimate a BARS
level strictly from resume evidence — years spent on it, seniority of the role
it was used in, and the specificity/impact of achievements described. Base it
only on what's written; when evidence is thin, default to 1 (entry) rather
than guessing higher.
- 1 (entry): mentioned, used in a junior/support capacity, or no depth of evidence.
- 2 (intermediate): used independently across multiple roles/projects with clear ownership.
- 3 (advanced): led others in it, owned it at a senior/staff level, or has standout, specific, high-impact evidence.`,
  });

  return cachedVertexModel;
}

async function extractResumeText(buffer: Buffer, format: ResumeFormat): Promise<string> {
  if (format === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return sanitizeResumeText(result.value);
  }

  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return sanitizeResumeText(result.text);
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      operation,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ResumeParseUnavailableError('Vertex resume parsing timed out.', undefined, { timeoutMs }));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callVertexForStructuredFields(resumeText: string) {
  let responseText = '';
  let finishReason: string | undefined;

  try {
    const result = await withTimeout(
      getVertexModel().generateContent({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: [
                  'Extract only the structured onboarding fields required for a career onboarding flow.',
                  'If you are unsure, return null or an empty list instead of guessing.',
                  'Return JSON only with no prose, markdown, or explanation.',
                  'years_experience must be a whole number or null.',
                  '',
                  'Resume text:',
                  resumeText,
                ].join('\n'),
              },
            ],
          },
        ],
      }),
      VERTEX_TIMEOUT_MS
    );

    const candidate = result.response.candidates?.[0];
    finishReason = candidate?.finishReason;

    responseText = (candidate?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('')
      .trim();

    // Vertex may set finishReason to MAX_TOKENS, SAFETY, RECITATION, or OTHER
    // when generation didn't complete normally. In those cases the payload is
    // partial or empty, so JSON.parse would fail with a confusing SyntaxError.
    if (finishReason && finishReason !== 'STOP') {
      throw new ResumeParseUnavailableError(
        `Vertex did not complete normally (finishReason=${finishReason}).`,
        undefined,
        { finishReason, responsePreview: responseText.slice(0, 1000) }
      );
    }

    if (!responseText) {
      throw new ResumeParseUnavailableError(
        'Vertex returned an empty response.',
        undefined,
        { finishReason }
      );
    }

    const parsedJson = JSON.parse(extractJsonPayload(responseText)) as unknown;
    return VertexResumeParseSchema.parse(parsedJson);
  } catch (error) {
    if (error instanceof ResumeParseUnavailableError) {
      throw error;
    }
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      throw new ResumeParseUnavailableError(
        'Vertex returned an invalid structured response.',
        error,
        {
          finishReason,
          validationIssues: error instanceof z.ZodError ? error.issues : undefined,
          responsePreview: responseText.slice(0, 1000),
        }
      );
    }
    throw new ResumeParseUnavailableError(
      'Vertex resume parsing failed.',
      error,
      {
        finishReason,
        responsePreview: responseText.slice(0, 1000),
        upstream: summarizeUnknownError(error),
      }
    );
  }
}

function normalizeStructuredResumeData(
  parsed: z.infer<typeof VertexResumeParseSchema>
): NormalizedResumeFields {
  return {
    current_role: normalizeOptionalText(parsed.current_role, 120),
    current_company: normalizeOptionalText(parsed.current_company, 120),
    years_experience: normalizeYearsExperience(parsed.years_experience),
    current_skills: normalizeSkillKeys(parsed.current_skills ?? []),
    industry: normalizeOptionalText(parsed.industry, 100),
    professional_function: normalizeOptionalText(parsed.professional_function, 100),
    skill_proficiency_estimates: normalizeSkillProficiencyEstimates(
      parsed.skill_proficiency_estimates ?? [],
    ),
  };
}

export async function parseResumeFile(input: ResumeUploadInput): Promise<ResumeParseResult> {
  const { buffer, filename = 'resume', mimeType } = input;

  if (!buffer || buffer.length === 0) {
    throw new ResumeParseInputError('A non-empty resume file is required.');
  }

  const format = detectResumeFormat(filename, mimeType);
  if (!format) {
    throw new ResumeParseInputError('Only PDF and DOCX resumes are supported.');
  }

  const extractedText = await extractResumeText(buffer, format);
  if (extractedText.length < MIN_EXTRACTED_TEXT_CHARS) {
    throw new ResumeParseInputError('Could not extract enough text from the resume.');
  }

  const parsed = await callVertexForStructuredFields(extractedText);
  const normalized = normalizeStructuredResumeData(parsed);

  return {
    ...normalized,
    resume_parsed: true,
  };
}

export const __resumeParserInternals = {
  detectResumeFormat,
  normalizeYearsExperience,
  normalizeSkillKeys,
  normalizeSkillProficiencyEstimates,
  extractJsonPayload,
  normalizeStructuredResumeData,
  initResumeSkillLookup,
  getSkillLookup,
};
