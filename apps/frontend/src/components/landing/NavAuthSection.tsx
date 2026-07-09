'use client';

// eslint-disable-next-line no-restricted-imports
import { useUser, useClerk } from '@clerk/nextjs';
import Link from 'next/link';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getPostAuthRedirect } from '@/lib/auth-redirect';

export function NavAuthSection() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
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

  if (!isLoaded) {
    return <div className="h-8 w-8 rounded-full bg-[var(--color-elevated)] animate-pulse" />;
  }

  if (!isSignedIn) {
    return (
      <Link
        href="/auth"
        className="rounded-lg bg-[var(--color-accent-cyan)] px-4 py-2 text-sm font-semibold text-zinc-900 hover:opacity-90 transition-opacity"
      >
        Get Started
      </Link>
    );
  }

  const initials = [user.firstName, user.lastName]
    .filter(Boolean)
    .map((n) => n![0])
    .join('')
    .toUpperCase() || user.emailAddresses[0]?.emailAddress[0]?.toUpperCase() || '?';

  const displayName = user.fullName || user.emailAddresses[0]?.emailAddress || 'Account';
  const email = user.emailAddresses[0]?.emailAddress;
  const onboardingComplete = user.publicMetadata?.onboardingComplete;
  const isAdmin = user.publicMetadata?.isAdmin;
  const userType = user.publicMetadata?.userType;

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--color-elevated)] pl-2 pr-3 py-1.5 hover:border-white/20 transition-colors"
        aria-label="Account menu"
      >
        {user.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Clerk avatar URL; remotePatterns vary by env
          <img src={user.imageUrl} alt={displayName} className="h-7 w-7 rounded-full object-cover" />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-accent-cyan)] text-xs font-bold text-zinc-900">
            {initials}
          </span>
        )}
        <span className="text-sm font-medium text-[var(--color-text-primary)] max-w-[120px] truncate hidden sm:block">
          {user.firstName || displayName}
        </span>
        <svg className={`w-3.5 h-3.5 text-[var(--color-text-secondary)] transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-56 rounded-xl border border-white/10 bg-[var(--color-card)] shadow-xl py-1 z-50">
          {/* User info */}
          <div className="px-4 py-3 border-b border-white/5">
            <p className="text-sm font-semibold text-white truncate">{displayName}</p>
            {email && <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">{email}</p>}
          </div>

          {/* Menu items */}
          <div className="py-1">
            <button
              onClick={() => { setOpen(false); router.push(getPostAuthRedirect(onboardingComplete, isAdmin, userType)); }}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-text-secondary)] hover:text-white hover:bg-white/5 transition-colors text-left"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              Dashboard
            </button>

            <button
              onClick={() => { setOpen(false); router.push('/onboarding'); }}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-text-secondary)] hover:text-white hover:bg-white/5 transition-colors text-left"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              Profile
            </button>
          </div>

          <div className="border-t border-white/5 py-1">
            <button
              onClick={() => signOut({ redirectUrl: '/' })}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-400 hover:text-red-300 hover:bg-white/5 transition-colors text-left"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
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
