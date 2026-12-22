import { z } from 'zod';

export const feedTabSchema = z.enum(['for-you', 'posts', 'articles']);

export const feedQuerySchema = z.object({
  tab: feedTabSchema.default('for-you'),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const trendingQuerySchema = z.object({
  type: z.enum(['articles']).default('articles'),
  range: z.enum(['7d']).default('7d'),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});

export const suggestionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10).default(3),
});

export const impressionsSchema = z
  .object({ post_ids: z.array(z.string().uuid()).min(1).max(50) })
  .strict();

export const bookmarksQuerySchema = z.object({
  type: z.enum(['article', 'post', 'all']).default('all'),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const mineQuerySchema = z.object({
  status: z.enum(['draft', 'scheduled', 'published']).optional(),
  kind: z.enum(['post', 'article']).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const adminReportsQuerySchema = z.object({
  status: z.enum(['open', 'resolved_removed', 'resolved_dismissed', 'all']).default('open'),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminReportActionSchema = z
  .object({
    action: z.enum(['remove', 'dismiss']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export type FeedTab = z.infer<typeof feedTabSchema>;
export type FeedQuery = z.infer<typeof feedQuerySchema>;

// ── admin moderation controls ─────────────────────────────────────────────

export const adminRestrictionsQuerySchema = z.object({
  active: z.enum(['true', 'false']).default('true'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const adminCreateRestrictionSchema = z
  .object({
    user_id: z.string().uuid(),
    kind: z.enum(['muted', 'no_links']),
    reason: z.string().trim().min(3).max(500),
    /** Omit for a permanent restriction. */
    days: z.number().int().min(1).max(365).optional(),
  })
  .strict();

export const adminBlockedDomainSchema = z
  .object({ domain: z.string().trim().min(3).max(253), reason: z.string().trim().max(200).optional() })
  .strict();

export const adminHiddenQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(30) });

export const adminHiddenActionSchema = z
  .object({ action: z.enum(['restore', 'remove']), note: z.string().trim().max(500).optional() })
  .strict();
