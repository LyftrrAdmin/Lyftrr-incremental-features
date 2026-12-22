import type { NextConfig } from "next";
import path from "path";

import { config } from "./src/config";

/** Production CSP: blocks Cloudflare Insights (static.cloudflareinsights.com/beacon) by omitting it from allowlists. */
function productionContentSecurityPolicy(): string {
  const apiOrigin = new URL(config.NEXT_PUBLIC_API_URL).origin;
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "'unsafe-eval'",
    "'wasm-unsafe-eval'",
    "https://*.clerk.com",
    "https://*.clerk.accounts.dev",
    "https://*.clerk.dev",
    "https://clerk.lyftrr.com",
    "https://challenges.cloudflare.com",
    "https://js.clerk.com",
    "https://clerk.com",
    "https://checkout.razorpay.com",
  ].join(" ");
  const connectParts = [
    "'self'",
    "https://*.clerk.com",
    "https://*.clerk.accounts.dev",
    "https://*.clerk.dev",
    "https://clerk.lyftrr.com",
    "https://challenges.cloudflare.com",
    "https://clerk-telemetry.com",
    "https://api.razorpay.com",
    "https://lumberjack.razorpay.com",
    // 100ms video calls (REST init + WebSocket signaling). Verify against
    // 100ms's current domain list before shipping — not independently
    // confirmed live from here.
    "https://*.100ms.live",
    "wss://*.100ms.live",
    apiOrigin,
  ].filter(Boolean);
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https: https://img.clerk.com",
    "font-src 'self' data:",
    `connect-src ${connectParts.join(" ")}`,
    "frame-src 'self' https://*.clerk.com https://*.clerk.accounts.dev https://clerk.lyftrr.com https://accounts.lyftrr.com https://challenges.cloudflare.com https://*.razorpay.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
      {
        protocol: "https",
        hostname: "images.clerk.dev",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  // The old trajectory results flow (options/summary) was superseded by
  // matches/detail (richer UI, still the only pages every real entry point
  // links to — see drift-log), but the old routes were never removed and
  // stayed directly reachable by URL. Redirecting here (rather than editing
  // every router.push('/trajectory/options'|'/trajectory/summary') call
  // site) covers both direct hits and internal client-side navigation in one
  // place — Next.js applies configured redirects to router.push/<Link> too,
  // not just first-load requests.
  async redirects() {
    return [
      { source: "/trajectory/options", destination: "/trajectory/matches", permanent: false },
      { source: "/trajectory/summary", destination: "/trajectory/detail", permanent: false },
    ];
  },
  async headers() {
    if (config.NODE_ENV !== "production") {
      return [];
    }
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: productionContentSecurityPolicy(),
          },
        ],
      },
      // public/videos/* (e.g. BrandPanel's background loop) has no filename
      // hashing, unlike _next/static/* which Next.js already caches
      // aggressively — without this, browser/edge caching for these files is
      // left entirely to Cloudflare's default per-path behavior rather than a
      // guaranteed origin signal. Safe to cache for a year since we rename
      // the file (not edit in place) if the video is ever swapped.
      {
        source: "/videos/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
