"use client";

import { useUser } from "@/lib/clerk-react";
import { Avatar } from "./Avatar";

export function AppTopBar() {
  const { user } = useUser();
  const displayName =
    user?.firstName ||
    user?.username ||
    user?.emailAddresses?.[0]?.emailAddress ||
    "";

  return (
    <header className="w-full px-6 py-4 flex items-center justify-between border-b border-white/8">
      <span className="text-lg font-extrabold tracking-tight text-[var(--color-accent-cyan)]">
        LYFTRR<sup className="text-[10px] align-super font-semibold">™</sup>
      </span>
      {user && (
        <div className="flex items-center gap-2.5">
          <Avatar name={displayName || "User"} src={user.imageUrl} size="sm" />
          {displayName && (
            <span className="text-sm text-text-secondary hidden sm:block">
              {displayName}
            </span>
          )}
        </div>
      )}
    </header>
  );
}
