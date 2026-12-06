import { createHash } from "node:crypto";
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

const issuePdfFilenames = new Map([
  ["Intune Weekly", "intune-weekly.pdf"],
  ["Awesome Intune", "awesome-intune-newsletter.pdf"],
]);

const legacyEditionDates = Object.freeze([
  "2026-04-28",
  "2026-05-05",
  "2026-05-12",
  "2026-05-19",
  "2026-05-26",
  "2026-06-02",
  "2026-06-09",
  "2026-06-16",
  "2026-06-23",
  "2026-06-30",
  "2026-07-07",
  "2026-07-14",
  "2026-07-21",
  "2026-07-28",
  "2026-08-04",
  "2026-08-11",
]);

export function getNewsletterRecipients(supabase, subscriberId) {
  return getConfirmedSubscribers(supabase, "newsletter", { subscriberId });
}

function issueLinks(issue) {
  return [
    ["Read the issue", `${NEWSLETTER_URL}/issues/${issue.date}`],
    ["Download PDF", `${NEWSLETTER_URL}/${issue.pdf}`],
  ];
}

async function verifyLocalIssuePdf(
  issue,
  pdfFile = new URL(`../public/newsletter/${issue.pdf}`, import.meta.url),
) {
  const filename = issuePdfFilenames.get(issue.brand);
  if (!filename) {
    throw new Error(`Invalid brand for issue ${issue.date}: ${issue.brand}`);
  }
  if (issue.pdf !== `editions/${issue.date}/${filename}`) {
    throw new Error(`Invalid PDF path for issue ${issue.date}`);
  }

  const expectedHash = issue.pdf_sha256;
  if (
    expectedHash === undefined &&
    issue.brand === "Intune Weekly" &&
    legacyEditionDates.includes(issue.date)
  ) {
    await access(pdfFile);
    return;
  }
  if (!expectedHash) {
    throw new Error(`Issue ${issue.date} is missing pdf_sha256.`);
  }

  const localHash = createHash("sha256")
    .update(await readFile(pdfFile))
    .digest("hex");
  if (localHash !== expectedHash) {
    throw new Error(
      `Local PDF for issue ${issue.date} has SHA-256 ${localHash}, expected ${expectedHash}.`,
    );
  }
}

export async function waitForPublishedIssue(
  issue,
  {
    fetch: fetchUrl = globalThis.fetch,
    pdfFile,
    attempts = 30,
    intervalMs = 30_000,
  } = {},
) {
  await verifyLocalIssuePdf(issue, pdfFile);
  const [[, pageUrl], [, pdfUrl]] = issueLinks(issue);
  const revision = newsletterRevision(issue);
  const revisionTag = `<meta name="newsletter-revision" content="${revision}"`;
  const expectedPdfHash = issue.pdf_sha256;
  let failures = [];

  for (let attempt = 0; attempt < attempts; attempt++) {
    const started = performance.now();
    const signal = AbortSignal.timeout(10_000);
    const results = await Promise.all(
      [pageUrl, pdfUrl].map(async (url) => {
        try {
          const isPage = url === pageUrl;
          const response = await fetchUrl(url, {
            method: isPage || expectedPdfHash !== undefined ? "GET" : "HEAD",
            redirect: "manual",
            cache: "no-store",
            signal,
          });
          if (response.status !== 200)
            return `${url} (HTTP ${response.status})`;
          if (isPage && !(await response.text()).includes(revisionTag))
            return `${url} (expected newsletter revision ${revision})`;
          if (!isPage && expectedPdfHash !== undefined) {
            const pdfHash = createHash("sha256")
              .update(Buffer.from(await response.arrayBuffer()))
              .digest("hex");
            if (pdfHash !== expectedPdfHash)
              return `${url} (expected PDF SHA-256 ${expectedPdfHash}, got ${pdfHash})`;
          }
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
    unsubscribe: unsubscribeLinks(subscriber, "newsletter", NEWSLETTER_URL),
  });
}

async function main() {
  const { values } = parseArgs({
    options: {
      date: { type: "string" },
      revision: { type: "string" },
      send: { type: "boolean" },
    },
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date ?? "")) {
    throw new Error(
      "Usage: node scripts/send-newsletter.mjs --date YYYY-MM-DD [--revision SHA256] [--send]",
    );
  }

  const editionsUrl = new URL(
    "../data/newsletter/editions.json",
    import.meta.url,
  );
  const editions = JSON.parse(await readFile(editionsUrl, "utf8"));
  const issue = editions.find(({ date }) => date === values.date);
  if (!issue) throw new Error(`No newsletter issue found for ${values.date}`);
  if (values.revision !== undefined) {
    const revision = newsletterRevision(issue);
    if (revision !== values.revision) {
      throw new Error(
        `Issue ${issue.date} has revision ${revision}, expected ${values.revision}.`,
      );
    }
  }

  const send = values.send === true;
  if (send) {
    console.log(`Checking public availability for issue ${issue.date}.`);
    await waitForPublishedIssue(issue);
  } else {
    await verifyLocalIssuePdf(issue);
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
