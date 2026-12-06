import Image from "next/image";
import type { Metadata } from "next";
import { SubscribeForm } from "~/components/newsletter/SubscribeForm";
import {
  NEWSLETTER_DESCRIPTION,
  NEWSLETTER_NAME,
  NEWSLETTER_ORIGIN,
  editionAssetPath,
  issuePath,
} from "~/lib/newsletter";
import {
  formatIssueDate,
  getNewsletterIssues,
  getNewsletterSponsors,
} from "~/lib/newsletter.server";
import { IssueLinks } from "./IssueLinks";
import { NewsletterSponsors } from "./NewsletterSponsors";

const latestIssue = getNewsletterIssues()[0];

export const metadata: Metadata = {
  title: NEWSLETTER_NAME,
  description: NEWSLETTER_DESCRIPTION,
  alternates: { canonical: `${NEWSLETTER_ORIGIN}/` },
  openGraph: {
    title: NEWSLETTER_NAME,
    description: NEWSLETTER_DESCRIPTION,
    siteName: NEWSLETTER_NAME,
    url: NEWSLETTER_ORIGIN,
    images: latestIssue
      ? [`${NEWSLETTER_ORIGIN}${editionAssetPath(latestIssue.cover)}`]
      : [`${NEWSLETTER_ORIGIN}/awesome-a-512.png`],
  },
  twitter: {
    card: "summary_large_image",
    title: NEWSLETTER_NAME,
    description: NEWSLETTER_DESCRIPTION,
    images: latestIssue
      ? [`${NEWSLETTER_ORIGIN}${editionAssetPath(latestIssue.cover)}`]
      : undefined,
  },
};

export default function NewsletterPage() {
  const issues = getNewsletterIssues();
  const latest = issues[0];

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-[var(--container-padding)] pt-28 pb-16 sm:space-y-12 sm:pt-36 sm:pb-24">
      <section className="grid gap-6 border-b border-[var(--border-subtle)] pb-8 md:grid-cols-[1.2fr_1fr] md:items-end md:gap-10">
        <div>
          <h1 className="font-display text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-6xl">
            Awesome Intune{" "}
            <span className="text-[var(--accent-primary)]">Newsletter</span>
          </h1>
          <p className="mt-4 max-w-md text-base text-[var(--text-secondary)] sm:text-lg">
            {NEWSLETTER_DESCRIPTION}
          </p>
        </div>
        <div className="min-w-0 md:pb-1" aria-label="Newsletter signup">
          <SubscribeForm
            list="newsletter"
            description="Confirm by email to receive new issues."
            buttonLabel="Subscribe"
          />
        </div>
      </section>

      {latest && (
        <section
          aria-labelledby="latest-issue"
          className="grid gap-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-5 sm:p-7 md:grid-cols-2 md:items-center md:gap-8"
        >
          <Image
            src={editionAssetPath(latest.cover)}
            alt={`${latest.brand} issue cover`}
            width={1920}
            height={1080}
            preload
            unoptimized
            className="aspect-video h-auto w-full rounded-lg object-cover"
          />
          <div className="min-w-0 space-y-3">
            <h2
              id="latest-issue"
              className="text-sm font-semibold text-[var(--accent-primary)]"
            >
              Latest issue
            </h2>
            <p className="font-display text-2xl leading-tight font-semibold sm:text-3xl">
              {latest.headline}
            </p>
            <p className="text-sm text-[var(--text-secondary)]">
              <time dateTime={latest.date}>{formatIssueDate(latest.date)}</time>
              {latest.brand === "Intune Weekly" &&
                " · Published as Intune Weekly"}
            </p>
            <IssueLinks issue={latest} showIssue />
          </div>
        </section>
      )}

      <NewsletterSponsors sponsors={getNewsletterSponsors()} />

      <section aria-labelledby="issue-archive">
        <div className="flex items-center justify-between gap-4 pb-4">
          <h2
            id="issue-archive"
            className="font-display text-3xl font-semibold"
          >
            Issue archive
          </h2>
          <a
            href="/feed.xml"
            className="font-semibold text-[var(--accent-primary)] underline underline-offset-4"
          >
            RSS feed
          </a>
        </div>
        <ol className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {issues.map((issue) => (
            <li
              key={issue.date}
              className="grid gap-2 py-4 sm:grid-cols-[10rem_1fr_auto] sm:items-start sm:gap-5"
            >
              <div className="space-y-1 text-sm text-[var(--text-secondary)]">
                <time dateTime={issue.date}>{formatIssueDate(issue.date)}</time>
                {issue.brand === "Intune Weekly" && (
                  <p className="text-xs">Published as Intune Weekly</p>
                )}
              </div>
              <a
                className="min-w-0 font-semibold hover:text-[var(--accent-primary)] hover:underline"
                href={issuePath(issue.date)}
              >
                {issue.headline}
              </a>
              <a
                href={editionAssetPath(issue.pdf)}
                download
                className="w-fit text-sm font-semibold text-[var(--accent-primary)] underline underline-offset-4"
              >
                Download PDF
              </a>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
