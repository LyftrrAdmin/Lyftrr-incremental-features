'use client';

import { useState, useRef, useEffect } from 'react';
import { sharePost } from '@/lib/feed-api';

export function ShareMenu({
  postId,
  postTitle,
  onShareComplete,
}: {
  postId: string;
  postTitle?: string | null;
  onShareComplete?: (newCount: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleShare = async (
    channel: 'linkedin' | 'x' | 'whatsapp' | 'copy_link',
  ) => {
    setLoading(true);
    try {
      const res = await sharePost(postId, channel);
      onShareComplete?.(res.share_count);
      const url = res.share_url;

      if (channel === 'copy_link') {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => {
          setCopied(false);
          setOpen(false);
        }, 1500);
      } else if (channel === 'linkedin') {
        window.open(
          `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
          '_blank',
          'noopener,noreferrer',
        );
        setOpen(false);
      } else if (channel === 'x') {
        const text = postTitle ? `${postTitle} on Lyftrr` : 'Check this out on Lyftrr';
        window.open(
          `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
          '_blank',
          'noopener,noreferrer',
        );
        setOpen(false);
      } else if (channel === 'whatsapp') {
        window.open(
          `https://api.whatsapp.com/send?text=${encodeURIComponent(url)}`,
          '_blank',
          'noopener,noreferrer',
        );
        setOpen(false);
      }
    } catch {
      // Fallback: local copy
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {
        // Ignore
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative inline-block text-left" ref={menuRef}>
      <button
        type="button"
        aria-label="Share post"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text hover:text-white transition-colors"
      >
        <span
          aria-hidden
          className="inline-block h-[13px] w-[13px] shrink-0 rotate-90 bg-feeds-meta-text"
          style={{
            WebkitMaskSize: 'contain',
            maskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            maskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskPosition: 'center',
            WebkitMaskImage: 'url(/images/feeds-repost-icon.png)',
            maskImage: 'url(/images/feeds-repost-icon.png)',
          }}
        />
      </button>

      {open && (
        <div className="absolute bottom-full mb-2 right-0 z-50 w-44 rounded-xl border border-dash-panel-border bg-dash-panel-bg p-1.5 shadow-xl font-outfit text-xs">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleShare('linkedin')}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-text-secondary hover:bg-elevated hover:text-white text-left transition-colors"
          >
            <span className="font-semibold text-blue-400">in</span>
            LinkedIn
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleShare('x')}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-text-secondary hover:bg-elevated hover:text-white text-left transition-colors"
          >
            <span className="font-bold text-white">𝕏</span>
            X (Twitter)
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleShare('whatsapp')}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-text-secondary hover:bg-elevated hover:text-white text-left transition-colors"
          >
            <span className="font-bold text-green-400">W</span>
            WhatsApp
          </button>
          <div className="my-1 border-t border-divider" />
          <button
            type="button"
            disabled={loading}
            onClick={() => handleShare('copy_link')}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-text-secondary hover:bg-elevated hover:text-white text-left transition-colors"
          >
            <span>🔗</span>
            {copied ? <span className="brand-gradient-text font-medium">Copied!</span> : 'Copy Link'}
          </button>
        </div>
      )}
    </div>
  );
}
