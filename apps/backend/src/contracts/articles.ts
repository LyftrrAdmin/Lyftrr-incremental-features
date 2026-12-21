import { z } from 'zod';

const tagsSchema = z.array(z.string().trim().min(1).max(64)).max(8);

export const createArticleSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    subtitle: z.string().trim().max(300).optional(),
    /** Editor document (TipTap JSON). Stored for re-editing only; never rendered server-side. */
    body_json: z.record(z.string(), z.unknown()).optional(),
    /** Editor HTML. ALWAYS re-sanitised on the server before storage. */
    body_html: z.string().max(300_000).default(''),
    cover_media_id: z.string().uuid().optional(),
    tags: tagsSchema.default([]),
  })
  .strict();

export const updateArticleSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    subtitle: z.string().trim().max(300).nullable().optional(),
    body_json: z.record(z.string(), z.unknown()).nullable().optional(),
    body_html: z.string().max(300_000).optional(),
    cover_media_id: z.string().uuid().nullable().optional(),
    tags: tagsSchema.optional(),
  })
  .strict();

export const publicArticleQuerySchema = z.object({
  ref: z.string().trim().max(64).regex(/^[A-Za-z0-9_-]+$/).optional(),
});

export const articleVisitSchema = z
  .object({ ref: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/) })
  .strict();

export type CreateArticleInput = z.infer<typeof createArticleSchema>;
export type UpdateArticleInput = z.infer<typeof updateArticleSchema>;
