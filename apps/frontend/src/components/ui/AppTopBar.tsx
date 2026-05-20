"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser } from "@/lib/clerk-react";
import { Avatar } from "./Avatar";

const NAV_ITEMS = [
  { label: "Rise",     href: "/rise",     match: ["/rise", "/trajectory"] },
  { label: "Connect",  href: "/connect",  match: ["/connect"] },
  { label: "Sessions", href: "/sessions", match: ["/sessions"] },
  { label: "Profile",  href: "/profile",  match: ["/profile"] },
];

export function AppTopBar() {
  const { user } = useUser();
  const pathname = usePathname();

  const displayName =
    user?.firstName ||
    user?.username ||
    user?.emailAddresses?.[0]?.emailAddress ||
    "";

  function isActive(match: string[]) {
    return match.some(prefix => pathname.startsWith(prefix));
  }

  return (
    <header className="sticky top-0 z-40 w-full h-14 bg-[#0d0d0d]/95 backdrop-blur-md border-b border-white/[0.06] flex items-center">
      <div className="w-full max-w-7xl mx-auto px-6 flex items-center justify-between gap-6">
        <Link href="/rise" className="text-base font-extrabold tracking-tight text-accent-cyan shrink-0">
          LYFTRR<sup className="text-[9px] align-super font-semibold">™</sup>
        </Link>

        <nav className="hidden md:flex items-center gap-0.5">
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
        </nav>

        {user && (
          <div className="flex items-center gap-2.5 shrink-0">
            {displayName && (
              <span className="text-sm text-zinc-400 hidden sm:block">{displayName}</span>
            )}
            <Avatar name={displayName || "User"} src={user.imageUrl} size="sm" />
          </div>
        )}
      </div>
    </header>
  );
}
