"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import { useUser } from "@/lib/clerk-react";
// eslint-disable-next-line no-restricted-imports
import { useClerk } from "@clerk/nextjs";
import { Avatar } from "./Avatar";
import { MobileMenuButton, MobileNavLinkItem, MobileNavOverlay } from "./TopBarMobileMenu";
import { RISE_HOME_URL } from "@/lib/auth-redirect";

// Sessions returns in P3 when the /sessions route ships.
const NAV_ITEMS = [
  { label: "Rise",     href: RISE_HOME_URL,     match: [RISE_HOME_URL, "/trajectory"] },
  { label: "Connect",  href: "/connect-lifter",    match: ["/connect", "/lifter"] },
  { label: "Profile",  href: "/dashboard-profile",  match: ["/dashboard-profile"] },
];

export function AppTopBar({ hideNav = false }: { hideNav?: boolean }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const displayName =
    user?.firstName ||
    user?.username ||
    user?.emailAddresses?.[0]?.emailAddress ||
    "";

  const email = user?.emailAddresses?.[0]?.emailAddress;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function isActive(match: string[]) {
    return match.some(prefix => pathname.startsWith(prefix));
  }

  return (
    <header className="sticky top-0 z-40 w-full h-14 bg-zinc-950/95 backdrop-blur-md border-b border-white/[0.06] flex items-center">
      <div className="w-full max-w-7xl mx-auto px-6 flex items-center justify-between gap-6">
        {hideNav ? (
          <span className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-5 w-auto object-contain" />
          </span>
        ) : (
          <Link href="/dashboard" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-5 w-auto object-contain" />
          </Link>
        )}

        {!hideNav && <nav className="hidden md:flex items-center gap-0.5">
          {NAV_ITEMS.map(item => (
            <Link
              key={item.href}
              href={item.href}
              className={[
                "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                isActive(item.match)
                  ? "text-accent-cyan bg-accent-cyan/10"
                  : "text-zinc-500 hover:text-zinc-200 hover:bg-white/5",
              ].join(" ")}
            >
              {item.label}
            </Link>
          ))}
        </nav>}

        {!hideNav && (
          <MobileMenuButton
            open={mobileNavOpen}
            onToggle={() => setMobileNavOpen((o) => !o)}
            breakpoint="md"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/5 md:hidden"
          />
        )}

        {user && (
          <div ref={menuRef} className="relative shrink-0">
            <button
              onClick={() => setOpen(o => !o)}
              className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 pl-2 pr-3 py-1.5 hover:border-white/20 transition-colors"
              aria-label="Account menu"
            >
              <Avatar name={displayName || "User"} src={user.imageUrl} size="sm" />
              {displayName && (
                <span className="text-sm text-zinc-400 hidden sm:block">{displayName}</span>
              )}
              <svg className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {open && (
              <div className="absolute right-0 mt-2 w-56 rounded-xl border border-white/10 bg-zinc-900 shadow-xl py-1 z-50">
                <div className="px-4 py-3 border-b border-white/5">
                  <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                  {email && <p className="text-xs text-zinc-500 truncate mt-0.5">{email}</p>}
                </div>

                <div className="py-1">
                  <Link
                    href="/dashboard"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                    </svg>
                    Dashboard
                  </Link>
                  <Link
                    href="/settings/subscription"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Upgrade Plan
                  </Link>
                </div>

                <div className="border-t border-white/5 py-1">
                  <button
                    onClick={() => signOut({ redirectUrl: "/" })}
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
        )}
      </div>

      {!hideNav && (
        <MobileNavOverlay
          open={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          breakpoint="md"
          panelClassName="bg-zinc-950/95 backdrop-blur-md"
        >
          {NAV_ITEMS.map((item) => (
            <MobileNavLinkItem
              key={item.href}
              href={item.href}
              active={isActive(item.match)}
              onClick={() => setMobileNavOpen(false)}
              activeClassName="text-accent-cyan font-semibold"
              inactiveClassName="text-zinc-400 hover:text-zinc-200"
            >
              {item.label}
            </MobileNavLinkItem>
          ))}
        </MobileNavOverlay>
      )}
    </header>
  );
}
