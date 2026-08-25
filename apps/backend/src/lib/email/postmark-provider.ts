import * as postmark from 'postmark';
import { config } from '../../config';
import type { EmailProvider, OutboundEmail } from './types';

let client: postmark.ServerClient | null = null;

function getClient(): postmark.ServerClient {
  if (!client) {
    if (!config.POSTMARK_SERVER_TOKEN) throw new Error('postmark_not_configured');
    client = new postmark.ServerClient(config.POSTMARK_SERVER_TOKEN);
  }
  return client;
}

export const postmarkEmailProvider: EmailProvider = {
  isConfigured(): boolean {
    return Boolean(config.POSTMARK_SERVER_TOKEN);
  },

  async send(email: OutboundEmail): Promise<void> {
    if (!email.htmlBody && !email.textBody) {
      throw new Error('email_missing_body');
    }
    const c = getClient();
    await c.sendEmail({
      From: config.POSTMARK_FROM_EMAIL,
      To: email.to,
      Subject: email.subject,
      HtmlBody: email.htmlBody,
      TextBody: email.textBody,
      MessageStream: 'outbound',
      Attachments: email.attachments?.map((a) => ({
        Name: a.name,
        Content: a.content,
        ContentType: a.contentType,
        ContentID: null,
      })),
    });
  },
};
