import { z } from 'zod';

export const sendConnectRequestSchema = z.object({
  recipient_id: z.string().uuid(),
}).strict();

export const respondToConnectRequestSchema = z.object({
  decision: z.enum(['accept', 'decline']),
}).strict();

export const sendPeerMessageSchema = z.object({
  content: z.string().min(1).max(4000),
}).strict();

export type SendConnectRequestBody = z.infer<typeof sendConnectRequestSchema>;
export type RespondToConnectRequestBody = z.infer<typeof respondToConnectRequestSchema>;
export type SendPeerMessageBody = z.infer<typeof sendPeerMessageSchema>;
