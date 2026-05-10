"use client";

// eslint-disable-next-line no-restricted-imports
import { useAuth } from "@clerk/nextjs";
import { useEffect } from "react";

const TOKEN_KEY = "lyftrr_auth_token";
// Clerk JWTs expire in 60s by default — refresh every 50s to stay ahead
const REFRESH_INTERVAL_MS = 50_000;

export function TokenSync() {
  const { isSignedIn, getToken } = useAuth();

  useEffect(() => {
    if (!isSignedIn) {
      localStorage.removeItem(TOKEN_KEY);
      return;
    }

    async function sync() {
      const token = await getToken();
      if (token) localStorage.setItem(TOKEN_KEY, token);
    }

    sync();
    const id = setInterval(sync, REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [isSignedIn, getToken]);

  return null;
}
