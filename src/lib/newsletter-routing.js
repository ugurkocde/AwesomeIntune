export const NEWSLETTER_ORIGIN = "https://newsletter.awesomeintune.com";
export const NEWSLETTER_HOST = new URL(NEWSLETTER_ORIGIN).hostname;
export const NEWSLETTER_PREFIX = "/newsletter";
export const newsletterRouteRoots = ["/issues", "/editions"];
export const newsletterExactRoutes = [
  "/",
  "/feed.xml",
  "/sitemap.xml",
  "/robots.txt",
  "/confirm",
  "/unsubscribe",
];

/** @param {string} pathname */
export function newsletterInternalPathname(pathname) {
  return pathname === "/" ? NEWSLETTER_PREFIX : NEWSLETTER_PREFIX + pathname;
}

export function newsletterHosts() {
  const configured = process.env.NEWSLETTER_HOST?.toLowerCase();
  return [
    NEWSLETTER_HOST,
    ...(configured ? [configured] : []),
    ...(process.env.NODE_ENV !== "production" ? ["newsletter.localhost"] : []),
  ];
}
