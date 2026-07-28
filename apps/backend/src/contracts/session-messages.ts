import { z } from 'zod';

// Multipart now (mirrors report-issue/support-tickets): content is a text
// field alongside an optional `attachment` file, parsed by multer separately
// from this schema. content is optional here — an attachment-only message
// is allowed — but the route rejects a request with neither.
export const postMessageRequestSchema = z
  .object({
    content: z.string().trim().max(2000).optional(),
  })
  .strict();

// Fixed, small set — a real emoji picker with an open-ended set is a bigger
// feature than what was asked for; this is easy to extend later.
export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '😮'] as const;
export const reactionEmojiSchema = z.enum(REACTION_EMOJIS);

export const toggleReactionRequestSchema = z
  .object({
    emoji: reactionEmojiSchema,
  })
  .strict();

export const messageReactionSummarySchema = z.object({
  emoji: reactionEmojiSchema,
  count: z.number().int().positive(),
  reacted_by_me: z.boolean(),
});

export const sessionMessageViewSchema = z.object({
  id:          z.string().uuid(),
  session_id:  z.string().uuid(),
  sender_id:   z.string().uuid(),
  sender_name: z.string(),
  content:     z.string().nullable(),
  // Filename/mime are safe to expose directly; the storage key never is —
  // fetch a signed URL via GET .../attachment-url when has_attachment is true.
  has_attachment:      z.boolean(),
  attachment_filename: z.string().nullable(),
  attachment_mime:     z.string().nullable(),
  reactions:   z.array(messageReactionSummarySchema),
  sent_at:     z.string(), // ISO
});

export const sessionMessagesResponseSchema = z.object({
  messages: z.array(sessionMessageViewSchema),
});

export type PostMessageRequest        = z.infer<typeof postMessageRequestSchema>;
export type ToggleReactionRequest     = z.infer<typeof toggleReactionRequestSchema>;
export type MessageReactionSummary    = z.infer<typeof messageReactionSummarySchema>;
export type ReactionEmoji             = z.infer<typeof reactionEmojiSchema>;
export type SessionMessageView        = z.infer<typeof sessionMessageViewSchema>;
export type SessionMessagesResponse   = z.infer<typeof sessionMessagesResponseSchema>;
