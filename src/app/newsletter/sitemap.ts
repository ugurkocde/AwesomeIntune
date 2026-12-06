import type { MetadataRoute } from "next";
import { issuePath, NEWSLETTER_ORIGIN } from "~/lib/newsletter";
import { getNewsletterIssues } from "~/lib/newsletter.server";

export default function sitemap(): MetadataRoute.Sitemap {
  const issues = getNewsletterIssues();
  return [
    { url: `${NEWSLETTER_ORIGIN}/`, lastModified: issues[0]?.date },
    ...issues.map((issue) => ({
      url: `${NEWSLETTER_ORIGIN}${issuePath(issue.date)}`,
      lastModified: issue.date,
    })),
  ];
}
