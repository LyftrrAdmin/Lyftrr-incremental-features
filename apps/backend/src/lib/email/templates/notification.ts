import { escapeHtml, renderEmailLayout, renderParagraph } from '../layout';

/**
 * The email version of a generic in-app/push notification (session requested,
 * cancelled, reschedule accepted, feedback requested, reminders, payouts, ...):
 * the notification's title as the heading and its message as the body. This is
 * the one place every such email gets the shared layout, so a new notification
 * type needs no template of its own.
 */
export function renderNotificationEmail(title: string, message: string): { html: string; text: string } {
  const paragraphs = message
    .split(/\n{2,}/)
    .map((block) => renderParagraph(escapeHtml(block.trim()).replace(/\n/g, '<br>')))
    .join('');

  return {
    html: renderEmailLayout({ heading: title, preheader: message.slice(0, 120), bodyHtml: paragraphs }),
    text: message,
  };
}
