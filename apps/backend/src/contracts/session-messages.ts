import { z } from 'zod';

export const postMessageRequestSchema = z
  .object({
    content: z.string().trim().min(1).max(2000),
  })
  .strict();

export const sessionMessageViewSchema = z.object({
  id:          z.string().uuid(),
  session_id:  z.string().uuid(),
  sender_id:   z.string().uuid(),
  sender_name: z.string(),
  content:     z.string(),
  sent_at:     z.string(), // ISO
});

export const sessionMessagesResponseSchema = z.object({
  messages: z.array(sessionMessageViewSchema),
});

export type PostMessageRequest        = z.infer<typeof postMessageRequestSchema>;
export type SessionMessageView        = z.infer<typeof sessionMessageViewSchema>;
export type SessionMessagesResponse   = z.infer<typeof sessionMessagesResponseSchema>;
