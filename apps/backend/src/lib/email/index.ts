import { postmarkEmailProvider } from './postmark-provider';
import type { EmailProvider } from './types';

export type { EmailProvider, OutboundEmail } from './types';

/**
 * The single place that decides which transactional email provider is live.
 * To switch providers, write a new EmailProvider implementation and change
 * what this returns — no other file in the codebase references a provider
 * SDK directly.
 */
export function getEmailProvider(): EmailProvider {
  return postmarkEmailProvider;
}
