'use client';

import type { ReactNode } from 'react';

/** Shared modal shell for a top-bar nav item that isn't a plain navigable
 * link (e.g. "coming soon", or gated behind a plan) — used by both
 * LifterTopBar and DashboardTopBar so the two don't drift into
 * differently-styled popups for the same kind of interaction. */
export function TopBarNavPopup({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Defaults to a single "Got it" dismiss button. */
  footer?: ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="w-full max-w-sm rounded-[20px] bg-dash-card-bg p-6 text-center">
        <h3 className="font-outfit text-lg font-semibold text-white">{title}</h3>
        <div className="mt-2 font-urbanist text-sm text-dash-text-faint">{children}</div>
        <div className="mt-5 flex justify-center gap-3">
          {footer ?? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-[10px] bg-dash-primary-btn-bg px-6 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              Got it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
