export interface EmailAttachment {
  name: string;
  /** Base64-encoded file content. */
  content: string;
  contentType: string;
}

export interface OutboundEmail {
  to: string;
  subject: string;
  /** Rendered HTML body. At least one of htmlBody/textBody must be set. */
  htmlBody?: string;
  textBody?: string;
  attachments?: EmailAttachment[];
}

/**
 * Provider-agnostic transactional email sender. Every caller (notification
 * dispatch, Clerk email delivery, anything future) depends on this interface,
 * never on a specific provider's SDK directly — swapping providers means
 * writing a new implementation and changing the single wiring point in
 * `./index.ts`, not touching any call site.
 */
export interface EmailProvider {
  /** True when the provider has enough config to actually send. */
  isConfigured(): boolean;
  /** Throws if not configured — callers that treat email as best-effort
   * should check isConfigured()/catch, per the same convention as before. */
  send(email: OutboundEmail): Promise<void>;
}
