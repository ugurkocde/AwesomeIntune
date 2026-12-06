import { access, readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { newsletterRevision } from "../src/lib/newsletter-revision.mjs";
import { runNewsletterDelivery } from "./lib/newsletter-delivery.mjs";
import { renderNewsletterEmail } from "./lib/newsletter-email.mjs";
import {
  getConfirmedSubscribers,
  NEWSLETTER_URL,
  unsubscribeLinks,
} from "./lib/subscriber-email.mjs";

export function getNewsletterRecipients(supabase, subscriberId) {
  return getConfirmedSubscribers(supabase, "newsletter", { subscriberId });
}

function issueLinks(issue) {
  return [
    ["Read the issue", `${NEWSLETTER_URL}/issues/${issue.date}`],
    ["Download PDF", `${NEWSLETTER_URL}/${issue.pdf}`],
  ];
}

export async function waitForPublishedIssue(
  issue,
  {
    fetch: fetchUrl = globalThis.fetch,
    attempts = 30,
    intervalMs = 30_000,
  } = {},
) {
  const [[, pageUrl], [, pdfUrl]] = issueLinks(issue);
  const revision = newsletterRevision(issue);
  const revisionTag = `<meta name="newsletter-revision" content="${revision}"`;
  let failures = [];

  for (let attempt = 0; attempt < attempts; attempt++) {
    const started = performance.now();
    const signal = AbortSignal.timeout(10_000);
    const results = await Promise.all(
      [pageUrl, pdfUrl].map(async (url) => {
        try {
          const isPage = url === pageUrl;
          const response = await fetchUrl(url, {
            method: isPage ? "GET" : "HEAD",
            redirect: "manual",
            cache: "no-store",
            signal,
          });
          if (response.status !== 200)
            return `${url} (HTTP ${response.status})`;
          if (isPage && !(await response.text()).includes(revisionTag))
            return `${url} (expected newsletter revision ${revision})`;
          return null;
        } catch (error) {
          return `${url} (${error.message})`;
        }
      }),
    );
    failures = results.filter(Boolean);
    if (failures.length === 0) return;

    if (attempt + 1 < attempts) {
      await delay(Math.max(0, intervalMs - (performance.now() - started)));
    }
  }

  throw new Error(
    `Issue ${issue.date} is still unavailable after ${attempts} checks: ${failures.join(", ")}`,
  );
}

export function renderIssue(subscriber, issue) {
  const radar = issue.radar_items.map((item) => {
    const url = new URL(item.url);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error(`Invalid radar item URL for issue ${issue.date}`);
    }
    return { ...item, url: url.href };
  });

  return renderNewsletterEmail({
    subscriber,
    subject: issue.headline,
    paragraphs: [issue.date_range],
    links: issueLinks(issue),
    radar,
    unsubscribe: unsubscribeLinks(
      subscriber.unsubscribe_token,
      "newsletter",
      NEWSLETTER_URL,
    ),
  });
}

async function main() {
  const { values } = parseArgs({
    options: { date: { type: "string" }, send: { type: "boolean" } },
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date ?? "")) {
    throw new Error(
      "Usage: node scripts/send-newsletter.mjs --date YYYY-MM-DD [--send]",
    );
  }

  const editionsUrl = new URL(
    "../data/newsletter/editions.json",
    import.meta.url,
  );
  const editions = JSON.parse(await readFile(editionsUrl, "utf8"));
  const issue = editions.find(({ date }) => date === values.date);
  if (!issue) throw new Error(`No newsletter issue found for ${values.date}`);

  const expectedFilename =
    issue.brand === "Intune Weekly"
      ? "intune-weekly.pdf"
      : "awesome-intune-newsletter.pdf";
  if (issue.pdf !== `editions/${issue.date}/${expectedFilename}`) {
    throw new Error(`Invalid PDF path for issue ${issue.date}`);
  }
  await access(new URL(`../public/newsletter/${issue.pdf}`, import.meta.url));

  const send = values.send === true;
  if (send) {
    console.log(`Checking public availability for issue ${issue.date}.`);
    await waitForPublishedIssue(issue);
  }

  await runNewsletterDelivery({
    deliveryId: `newsletter:${issue.date}`,
    send,
    getRecipients: getNewsletterRecipients,
    render: (subscriber) => renderIssue(subscriber, issue),
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
