import {
  NEWSLETTER_HOST,
  NEWSLETTER_ORIGIN,
  newsletterHosts,
} from "./newsletter-routing.js";

export function isNewsletterHost(host: string) {
  const hostname = host.toLowerCase().split(":")[0];
  return hostname !== undefined && newsletterHosts().includes(hostname);
}

export function newsletterOrigin(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (
    process.env.NODE_ENV !== "production" &&
    host.toLowerCase().split(":")[0] !== NEWSLETTER_HOST &&
    isNewsletterHost(host)
  ) {
    const url = new URL(request.url);
    url.host = host;
    return url.origin;
  }
  return NEWSLETTER_ORIGIN;
}
