import { z } from 'zod';

export const REPORT_REASONS = ['spam', 'harassment', 'misinformation', 'inappropriate', 'off_topic', 'other'] as const;
export const SHARE_CHANNELS = ['linkedin', 'x', 'whatsapp', 'facebook', 'email', 'copy_link', 'other'] as const;
export const IMAGE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const pollInputSchema = z
  .object({
    options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
    ends_at: z.string().datetime().optional(),
  })
  .strict();

export const createPostSchema = z
  .object({
    body: z.string().max(3000).default(''),
    media_ids: z.array(z.string().uuid()).max(4).default([]),
    poll: pollInputSchema.optional(),
    /** ISO time in the future → the post is published automatically then. */
    scheduled_at: z.string().datetime().optional(),
    save_as_draft: z.boolean().default(false),
  })
  .strict()
  .refine((v) => !(v.save_as_draft && v.scheduled_at), { message: 'draft_and_schedule_conflict', path: ['scheduled_at'] });

export const updatePostSchema = z
  .object({
    body: z.string().max(3000).optional(),
    media_ids: z.array(z.string().uuid()).max(4).optional(),
    poll: pollInputSchema.nullable().optional(),
    scheduled_at: z.string().datetime().nullable().optional(),
    /** Draft or scheduled post → publish immediately. */
    publish_now: z.boolean().optional(),
  })
  .strict();

export const reportSchema = z
  .object({
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(500).optional(),
  })
  .strict();

export const shareSchema = z.object({ channel: z.enum(SHARE_CHANNELS).default('other') }).strict();

export const pollVoteSchema = z.object({ option_id: z.string().uuid() }).strict();

export const commentBodySchema = z
  .object({ body: z.string().trim().min(1).max(2000) })
  .strict();

export const commentsQuerySchema = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const uploadUrlSchema = z
  .object({
    content_type: z.enum(IMAGE_CONTENT_TYPES),
    size_bytes: z.number().int().min(1).max(5 * 1024 * 1024),
    purpose: z.enum(['post', 'article_cover', 'article_inline']).default('post'),
  })
  .strict();

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type ReportInput = z.infer<typeof reportSchema>;
