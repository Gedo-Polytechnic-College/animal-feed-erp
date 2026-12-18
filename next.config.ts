import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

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
};

export default withNextIntl(nextConfig);
