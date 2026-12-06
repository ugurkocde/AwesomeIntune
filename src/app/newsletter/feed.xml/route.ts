import {
  issuePath,
  NEWSLETTER_DESCRIPTION,
  NEWSLETTER_NAME,
  NEWSLETTER_ORIGIN,
} from "~/lib/newsletter";
import { getNewsletterIssues } from "~/lib/newsletter.server";
import { escapeXml } from "~/lib/rss";

export const dynamic = "force-static";

export function GET() {
  const items = getNewsletterIssues().map((issue) => {
    const url = escapeXml(`${NEWSLETTER_ORIGIN}${issuePath(issue.date)}`);
    return `    <item>
      <title>${escapeXml(issue.headline)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(issue.date).toUTCString()}</pubDate>
      <description>${escapeXml(issue.date_range)}</description>
    </item>`;
  });

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${NEWSLETTER_NAME}</title>
    <link>${NEWSLETTER_ORIGIN}/</link>
    <description>${escapeXml(NEWSLETTER_DESCRIPTION)}</description>
    <language>en</language>
${items.join("\n")}
  </channel>
</rss>
`,
    {
      headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
    },
  );
}
