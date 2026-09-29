import { describe, it, expect } from 'vitest';
import { renderNotificationEmail } from '../notification';

describe('renderNotificationEmail', () => {
  it('uses the title as the heading and the message as the body, with the raw message as plain text', () => {
    const { html, text } = renderNotificationEmail('Your session was cancelled', 'Asha cancelled your session.');

    expect(html).toContain('Your session was cancelled');
    expect(html).toContain('Asha cancelled your session.');
    expect(text).toBe('Asha cancelled your session.');
  });

  it('escapes HTML in the message, keeps line breaks and paragraphs', () => {
    const { html } = renderNotificationEmail('T', 'Line one\nLine <two>\n\nSecond paragraph');

    expect(html).toContain('Line one<br>Line &lt;two&gt;');
    expect(html).not.toContain('<two>');
    expect(html.match(/<p /g)?.length).toBe(2);
  });
});
