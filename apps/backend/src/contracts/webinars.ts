import { z } from 'zod';

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && Boolean(u.hostname);
    } catch {
      return false;
    }
  }, 'must be an https link');

const tags = z.array(z.string().trim().min(1).max(40)).max(5);

const videoProvider = z.enum(['external', 'lyftrr']);

export const createWebinarSchema = z
  .object({
    title: z.string().trim().min(5).max(150),
    description: z.string().trim().min(20).max(5000),
    starts_at: z.string().datetime({ offset: true }),
    duration_minutes: z.number().int().min(15).max(480),
    capacity: z.number().int().min(1).max(5000).optional(),
    price_paise: z.number().int().min(0).max(10_000_000).default(0),
    join_url: httpsUrl.optional(),
    /** 'lyftrr' = built-in 100ms room (no join_url needed); 'external' = host's own link. */
    video_provider: videoProvider.default('external'),
    allow_external: z.boolean().default(true),
    tags: tags.default([]),
  })
  .strict();

/** Generate a Teams meeting link from the (possibly unsaved) host form. */
export const teamsLinkSchema = z
  .object({
    title: z.string().trim().min(5).max(150),
    starts_at: z.string().datetime({ offset: true }),
    duration_minutes: z.number().int().min(15).max(480),
  })
  .strict();

export type TeamsLinkInput = z.infer<typeof teamsLinkSchema>;

export const updateWebinarSchema = z
  .object({
    title: z.string().trim().min(5).max(150).optional(),
    description: z.string().trim().min(20).max(5000).optional(),
    starts_at: z.string().datetime({ offset: true }).optional(),
    duration_minutes: z.number().int().min(15).max(480).optional(),
    capacity: z.number().int().min(1).max(5000).nullable().optional(),
    price_paise: z.number().int().min(0).max(10_000_000).optional(),
    join_url: httpsUrl.nullable().optional(),
    video_provider: videoProvider.optional(),
    recording_url: httpsUrl.nullable().optional(),
    allow_external: z.boolean().optional(),
    tags: tags.optional(),
  })
  .strict();

export const cancelWebinarSchema = z.object({ reason: z.string().trim().min(3).max(300) }).strict();

export const listWebinarsQuerySchema = z.object({
  phase: z.enum(['upcoming', 'past']).default('upcoming'),
  q: z.string().trim().max(100).optional(),
  tag: z.string().trim().max(40).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const mineQuerySchema = z.object({
  role: z.enum(['hosting', 'registered']).default('registered'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Per list (webinar people, journey people) on GET /api/webinars/people. */
export const peopleQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(9),
});

export const registerWebinarSchema = z
  .object({
    /** Required only for off-platform (signed-out) registrations. */
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().toLowerCase().email().max(200).optional(),
    /** Share / campaign reference, kept for attribution. */
    ref: z.string().trim().max(60).optional(),
  })
  .strict();

export const joinWebinarSchema = z.object({ token: z.string().trim().min(20).max(80).optional() }).strict();

export const adminWebinarsQuerySchema = z.object({
  status: z.enum(['published', 'draft', 'cancelled', 'all']).default('published'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const adminWebinarActionSchema = z
  .object({ action: z.enum(['hide', 'unhide', 'cancel']), reason: z.string().trim().min(3).max(300).optional() })
  .strict();

export type CreateWebinarInput = z.infer<typeof createWebinarSchema>;
export type UpdateWebinarInput = z.infer<typeof updateWebinarSchema>;
