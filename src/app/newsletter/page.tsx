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
  type NewsletterIssue,
} from "~/lib/newsletter.server";
import { IssueLinks } from "./IssueLinks";
import { NewsletterSponsors } from "./NewsletterSponsors";
import "./landing.css";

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

const issueSections = [
  [
    "On the radar",
    "The few changes worth your attention this week, and why they matter.",
  ],
  [
    "Landing in your tenant soon",
    "Rollouts about to reach production tenants, with dates.",
  ],
  ["On the horizon", "Announced changes further out, so you can plan ahead."],
  [
    "Action required",
    "Deadlines and retirements that need you to do something.",
  ],
  ["What shipped", "Features and fixes that reached general availability."],
  [
    "From the field",
    "Problems and workarounds reported by admins in the community.",
  ],
] as const;

const textLinkClass =
  "text-sm font-semibold text-[var(--accent-primary)] underline underline-offset-4";

function IssueMeta({
  issue,
  showNumber = false,
}: {
  issue: NewsletterIssue;
  showNumber?: boolean;
}) {
  return (
    <div className="space-y-1 text-sm text-[var(--text-secondary)]">
      <p>
        {showNumber && `Issue ${issue.edition_no} · `}
        <time dateTime={issue.date}>{formatIssueDate(issue.date)}</time>
      </p>
      {issue.brand === "Intune Weekly" && (
        <p className="text-xs text-[var(--text-tertiary)]">
          Published as Intune Weekly
        </p>
      )}
    </div>
  );
}

export default function NewsletterPage() {
  const issues = getNewsletterIssues();
  const latest = issues[0];
  const recent = issues.slice(1, 5);
  const earlier = issues.slice(5);

  return (
    <div className="mx-auto max-w-6xl px-[var(--container-padding)] pt-28 pb-16 sm:pt-36 sm:pb-24">
      <section className="grid gap-6 border-b border-[var(--border-subtle)] pb-8 md:grid-cols-[1.4fr_1fr] md:items-end md:gap-10 lg:pb-10">
        <h1 className="font-display text-4xl leading-none font-bold tracking-tight text-balance sm:text-5xl lg:text-7xl">
          Awesome Intune{" "}
          <span className="text-[var(--accent-primary)]">Newsletter</span>
        </h1>
        <div className="min-w-0 space-y-3">
          <p className="text-base text-pretty text-[var(--text-secondary)] sm:text-lg">
            {NEWSLETTER_DESCRIPTION}
          </p>
          <SubscribeForm
            list="newsletter"
            buttonLabel="Subscribe"
            description="Free. Confirm by email to receive new issues."
          />
          <a href="/feed.xml" className={textLinkClass}>
            RSS feed
          </a>
        </div>
      </section>

      {latest && (
        <section
          aria-labelledby="latest-issue"
          className="grid gap-6 py-8 md:grid-cols-[5fr_7fr] md:items-center md:gap-8 lg:gap-12 lg:py-12"
        >
          <Image
            src={editionAssetPath(latest.cover)}
            alt={`Cover of issue ${latest.edition_no}`}
            width={1920}
            height={1080}
            preload
            unoptimized
            className="aspect-video h-auto w-full rounded-xl border border-[var(--border-subtle)] object-cover md:order-last"
          />
          <div className="min-w-0 space-y-4">
            <div className="space-y-2">
              <p className="w-fit rounded-full border border-[var(--border-accent)] bg-[var(--accent-glow)] px-3 py-1 text-sm font-semibold text-[var(--accent-primary)]">
                Latest issue
              </p>
              <IssueMeta issue={latest} showNumber />
            </div>
            <h2
              id="latest-issue"
              className="font-display text-3xl leading-tight font-semibold tracking-tight text-balance"
            >
              {latest.headline}
            </h2>
            <div className="space-y-2">
              <h3 className="font-display text-base font-semibold">
                On the radar
              </h3>
              <ul className="list-disc space-y-1.5 pl-4 text-sm marker:text-[var(--accent-primary)]">
                {latest.radar_items.slice(0, 3).map((item) => (
                  <li key={item.url}>
                    <a
                      href={item.url}
                      rel="noopener noreferrer"
                      target="_blank"
                      className="underline decoration-[var(--border-medium)] underline-offset-4 hover:text-[var(--accent-primary)]"
                    >
                      {item.title}
                    </a>{" "}
                    <span className="text-[var(--text-tertiary)]">
                      · {item.source_label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <IssueLinks issue={latest} showIssue />
          </div>
        </section>
      )}

      <NewsletterSponsors sponsors={getNewsletterSponsors()} />

      <section aria-labelledby="issue-contents" className="mt-10 sm:mt-14">
        <h2
          id="issue-contents"
          className="font-display text-3xl font-semibold tracking-tight"
        >
          Inside every issue
        </h2>
        <p className="mt-2 text-pretty text-[var(--text-secondary)]">
          Six sections, in the same order every week, so you can skim to what
          you need.
        </p>
        <ul className="mt-5 grid border-b border-[var(--border-subtle)] sm:grid-cols-2 md:grid-cols-3">
          {issueSections.map(([title, description]) => (
            <li
              key={title}
              className="border-t border-[var(--border-subtle)] py-4 sm:px-5 sm:max-md:odd:pl-0 sm:max-md:even:border-l md:not-nth-[3n+1]:border-l md:nth-[3n+1]:pl-0"
            >
              <h3 className="font-display text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-pretty text-[var(--text-secondary)]">
                {description}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="recent-issues" className="mt-10 sm:mt-14">
        <div className="flex items-center justify-between gap-4 pb-4">
          <h2
            id="recent-issues"
            className="font-display text-3xl font-semibold tracking-tight"
          >
            Recent issues
          </h2>
          <a href="/feed.xml" className={textLinkClass}>
            RSS feed
          </a>
        </div>
        <ol className="border-y border-dotted border-[var(--border-medium)]">
          {recent.map((issue) => (
            <li
              key={issue.date}
              className="nl-row relative grid gap-4 border-b border-dotted border-[var(--border-medium)] py-5 last:border-b-0 md:grid-cols-[5fr_7fr] md:gap-8 md:py-6"
            >
              <div className="nl-thumbnail aspect-video overflow-hidden rounded-lg border border-[var(--border-subtle)]">
                <Image
                  src={editionAssetPath(issue.cover)}
                  alt={`Cover of issue ${issue.edition_no}`}
                  width={1920}
                  height={1080}
                  loading="lazy"
                  unoptimized
                  className="nl-thumbnail-image h-full w-full object-cover"
                />
              </div>
              <div className="flex min-w-0 flex-col justify-between gap-4">
                <h3 className="font-display text-xl leading-tight font-semibold text-balance md:pr-5 md:text-2xl">
                  <a
                    href={issuePath(issue.date)}
                    className="nl-row-link after:absolute after:inset-0"
                  >
                    {issue.headline}
                  </a>
                </h3>
                <span
                  aria-hidden="true"
                  className="nl-indicator pointer-events-none absolute top-7 right-0 hidden size-1.5 bg-[var(--accent-primary)] opacity-0 md:block"
                />
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <IssueMeta issue={issue} showNumber />
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="nl-read btn btn-primary pointer-events-none rounded-full! border! border-[var(--accent-solid)]! px-3! py-1.5!"
                    >
                      Read issue
                    </span>
                    <a
                      href={editionAssetPath(issue.pdf)}
                      download
                      aria-label={`Download PDF for issue ${issue.edition_no}`}
                      className={`relative z-10 ${textLinkClass}`}
                    >
                      PDF
                    </a>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>

        {earlier.length > 0 && (
          <>
            <h3 className="font-display mt-8 pb-3 text-xl font-semibold">
              Earlier issues
            </h3>
            <ol className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {earlier.map((issue) => (
                <li
                  key={issue.date}
                  className="grid gap-2 py-3 sm:grid-cols-[11rem_1fr_auto] sm:items-baseline sm:gap-5"
                >
                  <IssueMeta issue={issue} />
                  <a
                    className="font-semibold underline-offset-4 hover:text-[var(--accent-primary)] hover:underline"
                    href={issuePath(issue.date)}
                  >
                    {issue.headline}
                  </a>
                  <a
                    href={editionAssetPath(issue.pdf)}
                    download
                    aria-label={`Download PDF for issue ${issue.edition_no}`}
                    className={`w-fit ${textLinkClass}`}
                  >
                    PDF
                  </a>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
