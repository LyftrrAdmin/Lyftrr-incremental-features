'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useClerk, useUser } from '@/lib/clerk-react';
import { Avatar } from './Avatar';

/**
 * Placeholder matching AccountMenu's footprint while Clerk's `useUser()` is
 * still resolving — every topbar should render this instead of AccountMenu
 * until `isLoaded` is true, rather than falling back to a literal name like
 * "User Name" (which briefly reads as a wrong/compromised account).
 */
export function AccountMenuSkeleton() {
  return (
    <div
      aria-hidden
      className="flex h-10 animate-pulse items-center gap-2 rounded-full bg-elevated py-1 pl-1.5 pr-4"
    >
      <div className="h-6 w-6 rounded-full bg-white/10" />
      <div className="hidden h-3.5 w-16 rounded bg-white/10 sm:block" />
    </div>
  );
}

/**
 * Shared account dropdown for every topbar in the app (riser DashboardTopBar,
 * admin AdminTopBar). One implementation, one place to fix — don't inline a
 * second copy in a new topbar.
 */
export function AccountMenu({
  displayName,
  settingsHref,
  signOutRedirectUrl = '/',
}: {
  displayName: string;
  /** Omit to hide the Settings item entirely (e.g. admin has no settings page). */
  settingsHref?: string;
  signOutRedirectUrl?: string;
}) {
  const { user } = useUser();
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const email = user?.primaryEmailAddress?.emailAddress;
  const userType = user?.publicMetadata?.userType as 'riser' | 'lifter' | 'both' | undefined;
  const addRoleLabel = userType === 'riser' ? 'Add Lifter role' : userType === 'lifter' ? 'Add Riser role' : null;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-expanded={open}
        className="brand-gradient-bg flex h-10 items-center gap-2 rounded-full py-1 pl-1.5 pr-4 transition-opacity hover:opacity-90"
      >
        <Avatar name={displayName} src={user?.imageUrl} size="sm" />
        <span className="hidden max-w-[110px] truncate font-outfit text-sm font-medium text-white sm:block">
          {displayName}
        </span>
        <svg viewBox="0 0 12 7" fill="none" className={`h-2 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>
          <path d="M1.5 1.25L6 5.5L10.5 1.25" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-56 rounded-xl border-[0.5px] border-dash-panel-border bg-dash-panel-bg py-1 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
          <div className="border-b border-dash-card-divider px-4 py-3">
            <p className="truncate font-outfit text-sm font-semibold text-auth-text">{displayName}</p>
            {email && <p className="mt-0.5 truncate font-outfit text-xs text-dash-text-quiet">{email}</p>}
          </div>

          {settingsHref && (
            <div className="py-1">
              <Link
                href={settingsHref}
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left font-outfit text-sm text-dash-text-quiet transition-colors hover:bg-white/5 hover:text-white"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <circle cx="12" cy="12" r="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Settings
              </Link>
              <Link
                href="/connections"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left font-outfit text-sm text-dash-text-quiet transition-colors hover:bg-white/5 hover:text-white"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                Connections
              </Link>
              {addRoleLabel && (
                <Link
                  href="/settings/add-role"
                  onClick={() => setOpen(false)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left font-outfit text-sm text-dash-text-quiet transition-colors hover:bg-white/5 hover:text-white"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  {addRoleLabel}
                </Link>
              )}
            </div>
          )}

          <div className="border-t border-dash-card-divider py-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                void signOut({ redirectUrl: signOutRedirectUrl });
              }}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left font-outfit text-sm text-dash-badge-red transition-colors hover:bg-white/5"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
