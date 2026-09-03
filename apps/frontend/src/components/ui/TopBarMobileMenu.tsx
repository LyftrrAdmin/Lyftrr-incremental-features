'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';

interface MobileMenuButtonProps {
  open: boolean;
  onToggle: () => void;
  breakpoint?: 'md' | 'lg';
  className?: string;
}

export function MobileMenuButton({ open, onToggle, breakpoint = 'lg', className }: MobileMenuButtonProps) {
  const hiddenAtBreakpoint = breakpoint === 'md' ? 'md:hidden' : 'lg:hidden';
  return (
    <button
      type="button"
      aria-label={open ? 'Close menu' : 'Open menu'}
      aria-expanded={open}
      onClick={onToggle}
      className={
        className ??
        `flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-elevated text-text-primary transition-colors hover:bg-surface ${hiddenAtBreakpoint}`
      }
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4">
        {open ? (
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
        ) : (
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
        )}
      </svg>
    </button>
  );
}

interface MobileNavOverlayProps {
  open: boolean;
  onClose: () => void;
  breakpoint?: 'md' | 'lg';
  panelClassName?: string;
  children: ReactNode;
}

/**
 * Render as the last child of a `sticky`/`relative` header so `top-full`
 * positions the panel directly below the header regardless of header height —
 * avoids every call site hardcoding its own header height as a pixel offset.
 * Locks body scroll and closes on Escape/backdrop click while open.
 */
export function MobileNavOverlay({
  open,
  onClose,
  breakpoint = 'lg',
  panelClassName = 'bg-dash-header-bg',
  children,
}: MobileNavOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const hiddenAtBreakpoint = breakpoint === 'md' ? 'md:hidden' : 'lg:hidden';

  return (
    <>
      <div
        role="presentation"
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/60 ${hiddenAtBreakpoint}`}
      />
      <nav
        aria-label="Main"
        className={`absolute inset-x-0 top-full z-40 max-h-[75vh] overflow-y-auto border-t border-divider py-2 shadow-xl ${panelClassName} ${hiddenAtBreakpoint}`}
      >
        {children}
      </nav>
    </>
  );
}

interface MobileNavLinkItemProps {
  href: string | null;
  active: boolean;
  onClick: () => void;
  activeClassName?: string;
  inactiveClassName?: string;
  children: ReactNode;
}

export function MobileNavLinkItem({
  href,
  active,
  onClick,
  activeClassName = 'brand-gradient-text font-semibold',
  inactiveClassName = 'text-text-secondary hover:text-text-primary',
  children,
}: MobileNavLinkItemProps) {
  const className = `block w-full px-4 py-3 text-left font-outfit text-sm font-medium transition-colors hover:bg-elevated ${
    active ? activeClassName : inactiveClassName
  }`;

  if (href === null) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {children}
      </button>
    );
  }

  return (
    <Link href={href} onClick={onClick} className={className}>
      {children}
    </Link>
  );
}
