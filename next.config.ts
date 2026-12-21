import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

// 2026-12-21 audit (3.1): this app had no security headers at all.
// Baseline, low-risk set below; CSP ships Report-Only only (prod-only,
// no report-uri endpoint exists yet -- violations show in the browser
// console for now) so a misjudged directive can never break the app,
// only stop reporting. HSTS is prod-only too, since dev/LAN is plain HTTP.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(process.env.NODE_ENV === "production"
    ? [
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        {
          key: "Content-Security-Policy-Report-Only",
          value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Lets a phone on the same LAN load the dev server (next dev blocks
  // cross-origin dev-server requests by default). Only ever read by
  // `next dev` -- the key is omitted outright in a production build,
  // not just unused, so it has zero effect there either way.
  ...(process.env.NODE_ENV === "development" ? { allowedDevOrigins: ["10.166.115.111"] } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withNextIntl(nextConfig);
