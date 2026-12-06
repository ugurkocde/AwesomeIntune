import { NEWSLETTER_ORIGIN } from "~/lib/newsletter";

export const dynamic = "force-static";

export function GET() {
  return new Response(
    `User-agent: *\nAllow: /\nSitemap: ${NEWSLETTER_ORIGIN}/sitemap.xml\n`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
}
