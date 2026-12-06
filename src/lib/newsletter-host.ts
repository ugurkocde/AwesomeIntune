import { NEWSLETTER_ORIGIN } from "./newsletter";

const canonicalHost = new URL(NEWSLETTER_ORIGIN).hostname;

export function isNewsletterHost(host: string) {
  const hostname = host.toLowerCase().split(":")[0];
  return (
    hostname === canonicalHost ||
    hostname === process.env.NEWSLETTER_HOST?.toLowerCase() ||
    (process.env.NODE_ENV !== "production" &&
      hostname === "newsletter.localhost")
  );
}

export function newsletterOrigin(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (
    process.env.NODE_ENV !== "production" &&
    host.toLowerCase().split(":")[0] !== canonicalHost &&
    isNewsletterHost(host)
  ) {
    const url = new URL(request.url);
    url.host = host;
    return url.origin;
  }
  return NEWSLETTER_ORIGIN;
}
