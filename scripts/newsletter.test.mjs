import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getAnnouncementRecipients,
  renderAnnouncement,
} from "./announce-newsletter.mjs";
import { getToolSubscribers, planDeliveries } from "./notify-subscribers.mjs";
import {
  planNewsletterDeliveries,
  recipientKey,
} from "./lib/newsletter-delivery.mjs";
import {
  getNewsletterRecipients,
  renderIssue,
  waitForPublishedIssue,
} from "./send-newsletter.mjs";

const audience = [
  {
    id: "tools",
    newsletter_launch_eligible: true,
    confirmed: true,
    tool_alerts: true,
    newsletter: false,
  },
  { id: "newsletter", confirmed: true, tool_alerts: false, newsletter: true },
  {
    id: "both",
    newsletter_launch_eligible: true,
    confirmed: true,
    tool_alerts: true,
    newsletter: true,
  },
  { id: "pending", confirmed: false, tool_alerts: false, newsletter: true },
  {
    id: "pending-tools",
    newsletter_launch_eligible: true,
    confirmed: false,
    tool_alerts: true,
    newsletter: false,
  },
  { id: "neither", confirmed: true, tool_alerts: false, newsletter: false },
].map((row) => ({ ...row, email: `${row.id}@example.test` }));

function mockSubscribers() {
  return {
    from(table) {
      assert.equal(table, "subscribers");
      let rows = audience;
      return {
        select() {
          return this;
        },
        eq(key, value) {
          rows = rows.filter((row) => row[key] === value);
          return this;
        },
        order() {
          return this;
        },
        range(from, to) {
          return Promise.resolve({
            data: rows.slice(from, to + 1),
            error: null,
          });
        },
      };
    },
  };
}

test("weekly, launch, and tool alerts use confirmed list membership", async () => {
  const ids = (rows) => rows.map(({ id }) => id);
  const db = mockSubscribers();

  assert.deepEqual(ids(await getNewsletterRecipients(db)), [
    "newsletter",
    "both",
  ]);
  assert.deepEqual(ids(await getAnnouncementRecipients(db)), ["tools"]);
  const tools = await getToolSubscribers(db);
  assert.deepEqual(ids(tools), ["tools", "both"]);

  const previous = new Map([["tools", new Set(["tool-id"])]]);
  const planned = planDeliveries([{ id: "tool-id" }], tools, previous);
  assert.deepEqual(
    planned.map(({ subscriber }) => subscriber.id),
    ["both"],
  );
});

test("excludes delivered and uncertain recipients and handles repeated addresses", () => {
  const deliveryId = "newsletter:2026-08-11";
  const deliveries = new Map([["tools", new Set([deliveryId])]]);
  const claims = new Map([
    [recipientKey(deliveryId, "newsletter@example.test"), null],
    [recipientKey(deliveryId, "both@example.test"), "2026-08-11"],
  ]);
  const { pending, unresolved } = planNewsletterDeliveries(
    [...audience, { id: "second-row", email: "PENDING@example.test" }],
    deliveryId,
    deliveries,
    claims,
  );
  assert.deepEqual(
    [...pending.values()].map(({ id }) => id),
    ["pending", "pending-tools", "neither"],
  );
  assert.deepEqual(
    [...unresolved],
    [recipientKey(deliveryId, "newsletter@example.test")],
  );
});

test("email links use list-specific unsubscribe and the signup page", async () => {
  const subscriber = {
    ...audience[0],
    unsubscribe_token: "leave-token",
    newsletter_token: "confirm-token",
  };
  const message = renderAnnouncement(subscriber);
  assert.match(
    message.text,
    /newsletter\.awesomeintune\.com\/confirm\?token=confirm-token&list=newsletter/,
  );
  assert.match(
    message.headers["List-Unsubscribe"],
    /api\/unsubscribe\?token=leave-token&list=tools/,
  );
  assert.equal(
    message.headers["List-Unsubscribe-Post"],
    "List-Unsubscribe=One-Click",
  );

  const editionsFile = new URL(
    "../data/newsletter/editions.json",
    import.meta.url,
  );
  const [issue] = JSON.parse(await readFile(editionsFile, "utf8"));
  const weekly = renderIssue(subscriber, issue);
  assert.equal(weekly.subject, issue.headline);
  assert.match(
    weekly.headers["List-Unsubscribe"],
    /api\/unsubscribe\?token=leave-token&list=newsletter/,
  );
  assert.ok(weekly.html.includes(`${issue.date}/intune-weekly.pdf`));
  assert.ok(weekly.text.includes(`/issues/${issue.date}`));
  assert.ok(weekly.html.includes(issue.radar_items[0].url));
  assert.equal(weekly.attachments, undefined);
});

const pendingIssue = {
  date: "2026-12-08",
  pdf: "editions/2026-12-08/awesome-intune-newsletter.pdf",
};
const issuePageUrl = "https://newsletter.awesomeintune.com/issues/2026-12-08";
const issuePdfUrl =
  "https://newsletter.awesomeintune.com/editions/2026-12-08/awesome-intune-newsletter.pdf";

test("waits until both public issue links return HTTP 200", async () => {
  const statuses = [
    200,
    404,
    new Error("temporary network error"),
    200,
    200,
    200,
  ];
  const fetch = test.mock.fn(async () => {
    const status = statuses.shift();
    if (status instanceof Error) throw status;
    return { status };
  });

  await waitForPublishedIssue(pendingIssue, {
    fetch,
    attempts: 3,
    intervalMs: 0,
  });

  assert.deepEqual(
    fetch.mock.calls.map(({ arguments: [url, options] }) => [
      url,
      options.method,
      options.redirect,
    ]),
    Array.from({ length: 3 }, () => [
      [issuePageUrl, "HEAD", "manual"],
      [issuePdfUrl, "HEAD", "manual"],
    ]).flat(),
  );
});

test("fails after the last check if an issue link is unavailable", async () => {
  const fetch = test.mock.fn(async (url) => ({
    status: url === issuePageUrl ? 204 : 302,
  }));
  await assert.rejects(
    waitForPublishedIssue(pendingIssue, { fetch, attempts: 2, intervalMs: 0 }),
    {
      message: `Issue ${pendingIssue.date} is still unavailable after 2 checks: ${issuePageUrl} (HTTP 204), ${issuePdfUrl} (HTTP 302)`,
    },
  );
  assert.equal(fetch.mock.callCount(), 4);
});
