/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import "./src/env.js";
import {
  NEWSLETTER_PREFIX,
  newsletterExactRoutes,
  newsletterHosts,
  newsletterRouteRoots,
} from "./src/lib/newsletter-routing.js";

/** @type {import("next").NextConfig} */
const config = {
  allowedDevOrigins: [
    "newsletter.localhost",
    ...(process.env.NEWSLETTER_HOST ? [process.env.NEWSLETTER_HOST] : []),
  ],
  async rewrites() {
    const host = newsletterHosts()
      .map((hostname) => hostname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|");
    const sources = [
      ...newsletterExactRoutes,
      ...newsletterRouteRoots.map((root) => `${root}/:path*`),
    ];
    // Apply after middleware and before the main site's public files and pages.
    return {
      beforeFiles: sources.map((source) => ({
        source,
        has: [{ type: "host", value: `(?:${host})` }],
        destination:
          source === "/" ? NEWSLETTER_PREFIX : NEWSLETTER_PREFIX + source,
      })),
    };
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "github.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
        pathname: "/**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          // Content-Security-Policy is set per request with a nonce in
          // src/middleware.ts.
        ],
      },
    ];
  },
};

export default config;
