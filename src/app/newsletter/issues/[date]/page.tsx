import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  editionAssetPath,
  issuePath,
  NEWSLETTER_NAME,
  NEWSLETTER_ORIGIN,
} from "~/lib/newsletter";
import { newsletterRevision } from "~/lib/newsletter-revision.mjs";
import { formatIssueDate, getNewsletterIssues } from "~/lib/newsletter.server";
import { IssueLinks } from "../../IssueLinks";

type IssuePageProps = { params: Promise<{ date: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return getNewsletterIssues().map(({ date }) => ({ date }));
}

async function getIssue(params: IssuePageProps["params"]) {
  const { date } = await params;
  return (
    getNewsletterIssues().find((issue) => issue.date === date) ?? notFound()
  );
}

export async function generateMetadata({
  params,
}: IssuePageProps): Promise<Metadata> {
  const issue = await getIssue(params);
  const title = `${formatIssueDate(issue.date)} | ${NEWSLETTER_NAME}`;
  const url = `${NEWSLETTER_ORIGIN}${issuePath(issue.date)}`;
  const images = [`${NEWSLETTER_ORIGIN}${editionAssetPath(issue.cover)}`];

  return {
    title,
    description: issue.headline,
    alternates: { canonical: url },
    other: { "newsletter-revision": newsletterRevision(issue) },
    openGraph: {
      type: "article",
      title,
      description: issue.headline,
      url,
      images,
      siteName: NEWSLETTER_NAME,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: issue.headline,
      images,
    },
  };
}

export default async function IssuePage({ params }: IssuePageProps) {
  const issue = await getIssue(params);

  return (
    <article className="mx-auto max-w-3xl px-[var(--container-padding)] pt-28 pb-16 sm:pt-36 sm:pb-24">
      <Link
        href="/"
        prefetch={false}
        className="font-semibold text-[var(--accent-primary)] underline underline-offset-4"
      >
        All newsletter issues
      </Link>
      <header className="space-y-5 border-b border-[var(--border-subtle)] pt-7 pb-8">
        <p className="text-sm font-medium text-[var(--text-secondary)]">
          <time dateTime={issue.date}>{formatIssueDate(issue.date)}</time>
          {issue.brand === "Intune Weekly" && " · Published as Intune Weekly"}
        </p>
        <h1 className="font-display text-4xl leading-[1.08] font-bold tracking-tight sm:text-5xl">
          {issue.headline}
        </h1>
        <IssueLinks issue={issue} />
      </header>

      <section aria-labelledby="issue-radar" className="pt-8">
        <h2 id="issue-radar" className="font-display text-3xl font-semibold">
          On the radar
        </h2>
        <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
          {issue.radar_items.map((item) => (
            <li key={item.title} className="space-y-2 py-5">
              <h3 className="font-display text-xl font-semibold">
                {item.title}
              </h3>
              <p className="text-[var(--text-secondary)]">{item.why}</p>
              <a
                href={item.url}
                className="text-sm font-semibold break-words text-[var(--accent-primary)] underline underline-offset-4"
              >
                {item.source_label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
