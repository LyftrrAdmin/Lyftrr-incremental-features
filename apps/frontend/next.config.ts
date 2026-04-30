import type { NextConfig } from "next";
import path from "path";

/** Production CSP: blocks Cloudflare Insights (static.cloudflareinsights.com/beacon) by omitting it from allowlists. */
function productionContentSecurityPolicy(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const apiOrigin = apiUrl ? new URL(apiUrl).origin : "";
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "'unsafe-eval'",
    "'wasm-unsafe-eval'",
    "https://*.clerk.com",
    "https://*.clerk.accounts.dev",
    "https://*.clerk.dev",
    "https://challenges.cloudflare.com",
    "https://js.clerk.com",
    "https://clerk.com",
  ].join(" ");
  const connectParts = [
    "'self'",
    "https://*.clerk.com",
    "https://*.clerk.accounts.dev",
    "https://*.clerk.dev",
    "https://challenges.cloudflare.com",
    apiOrigin,
  ].filter(Boolean);
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectParts.join(" ")}`,
    "frame-src 'self' https://*.clerk.com https://*.clerk.accounts.dev https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
  async headers() {
    if (process.env.NODE_ENV !== "production") {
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
    ];
  },
};

export default nextConfig;
