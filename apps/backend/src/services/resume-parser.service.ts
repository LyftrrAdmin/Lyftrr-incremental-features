import path from 'path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { VertexAI, SchemaType, type ResponseSchema } from '@google-cloud/vertexai';
import { SKILLS } from '@lyftrr/constants';
import { z } from 'zod';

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
  },
};

const VertexResumeParseSchema = z.object({
  current_role: z.union([z.string(), z.number()]).nullable().optional(),
  current_company: z.union([z.string(), z.number()]).nullable().optional(),
  years_experience: z.union([z.string(), z.number()]).nullable().optional(),
  current_skills: z.array(z.union([z.string(), z.number()])).optional().default([]),
  industry: z.union([z.string(), z.number()]).nullable().optional(),
  professional_function: z.union([z.string(), z.number()]).nullable().optional(),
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

const SKILL_LOOKUP = buildSkillLookup();

function buildSkillLookup(): Map<string, string> {
  const lookup = new Map<string, string>();

  function add(alias: string, skillKey: string) {
    const normalized = normalizeToken(alias);
    if (normalized) lookup.set(normalized, skillKey);
  }

  for (const [skillKey, meta] of Object.entries(SKILLS)) {
    add(skillKey, skillKey);
    add(skillKey.replace(/_/g, ' '), skillKey);
    add(meta.label, skillKey);
  }

  add('node', 'nodejs');
  add('node js', 'nodejs');
  add('node.js', 'nodejs');
  add('reactjs', 'react');
  add('react.js', 'react');
  add('ts', 'typescript');
  add('js', 'javascript');
  add('go', 'golang');
  add('golang', 'golang');
  add('gcp', 'cloud_gcp');
  add('google cloud', 'cloud_gcp');
  add('google cloud platform', 'cloud_gcp');
  add('aws', 'cloud_aws');
  add('amazon web services', 'cloud_aws');
  add('machine learning', 'machine_learning');
  add('ml', 'machine_learning');
  add('data analytics', 'data_analysis');
  add('analytics', 'data_analysis');
  add('problem solving', 'problem_solving');
  add('critical thinking', 'critical_thinking');
  add('stakeholder management', 'stakeholder_mgmt');
  add('product manager', 'product_management');
  add('project manager', 'project_management');
  add('team management', 'team_leadership');
  add('leadership', 'team_leadership');
  add('saas', 'saas');
  add('e commerce', 'ecommerce');
  add('e-commerce', 'ecommerce');
  add('business development', 'business_dev');
  add('digital marketing', 'marketing');
  add('analytical thinking', 'analytics_thinking');

  return lookup;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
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
    const skillKey = SKILL_LOOKUP.get(normalizeToken(skillLabel));
    if (skillKey) {
      deduped.add(skillKey);
    }
  }

  return Array.from(deduped).slice(0, 12);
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
      temperature: 0.2,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
      responseSchema: VERTEX_RESPONSE_SCHEMA,
    },
    systemInstruction: `You extract onboarding fields from resume text.
Return only JSON that matches the schema.
Do not invent facts.
If a value is not clearly supported, return null or [].
Only include skills explicitly evidenced in the resume.
Prefer concise role, company, industry, and professional function names.`,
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

    responseText = (result.response.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('')
      .trim();

    if (!responseText) {
      throw new ResumeParseUnavailableError('Vertex returned an empty response.');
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
          validationIssues: error instanceof z.ZodError ? error.issues : undefined,
          responsePreview: responseText.slice(0, 1000),
        }
      );
    }
    throw new ResumeParseUnavailableError(
      'Vertex resume parsing failed.',
      error,
      {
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
  };
}

function hasMeaningfulParsedData(parsed: NormalizedResumeFields): boolean {
  return Boolean(
    parsed.current_role ||
    parsed.current_company ||
    parsed.years_experience !== null ||
    parsed.current_skills.length > 0 ||
    parsed.industry ||
    parsed.professional_function
  );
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
  if (!hasMeaningfulParsedData(normalized)) {
    throw new ResumeParseInputError('Could not identify useful details from the resume.');
  }

  return {
    ...normalized,
    resume_parsed: true,
  };
}

export const __resumeParserInternals = {
  detectResumeFormat,
  normalizeYearsExperience,
  normalizeSkillKeys,
  extractJsonPayload,
  normalizeStructuredResumeData,
  hasMeaningfulParsedData,
};
