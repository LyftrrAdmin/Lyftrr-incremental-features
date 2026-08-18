import { z } from 'zod';

export const registerDeviceTokenSchema = z.object({
  platform: z.enum(['ios', 'android']),
  token:    z.string().min(1).max(4096),
}).strict();

export type RegisterDeviceTokenRequest = z.infer<typeof registerDeviceTokenSchema>;

export const testPushSchema = z.object({
  platform: z.enum(['ios', 'android']).optional(),
}).strict();

export type TestPushRequest = z.infer<typeof testPushSchema>;
