import React from 'react';

/**
 * Format numbers with "k" suffix for thousands (e.g. 1200 -> "1.2k", 100 -> "100")
 */
export function formatCount(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '0';
  if (n < 1000) return String(n);
  if (n < 10000) {
    const formatted = (n / 1000).toFixed(1);
    return formatted.endsWith('.0') ? `${Math.floor(n / 1000)}k` : `${formatted}k`;
  }
  return `${Math.floor(n / 1000)}k`;
}

/**
 * Format relative time (e.g. "2 hr", "1 hr", "3 d", "just now")
 */
export function formatRelativeTime(dateString: string | null | undefined): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSeconds < 60) return 'just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hr`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} d`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 4) return `${diffWeeks} w`;

  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Splits plain text and wraps #hashtags in styled spans
 */
export function renderBodyWithHashtags(
  text: string,
  onHashtagClick?: (tag: string) => void,
): React.ReactNode[] {
  if (!text) return [];
  const parts = text.split(/(#[a-zA-Z0-9_\/]+)/g);

  return parts.map((part, index) => {
    if (part.startsWith('#')) {
      const rawTag = part.slice(1);
      return React.createElement(
        'span',
        {
          key: `${part}-${index}`,
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation();
            onHashtagClick?.(rawTag);
          },
          className: 'brand-gradient-text cursor-pointer hover:underline',
        },
        part,
      );
    }
    return part;
  });
}
