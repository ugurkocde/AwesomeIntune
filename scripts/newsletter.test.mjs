import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getAnnouncementRecipients,
  renderAnnouncement,
} from "./announce-newsletter.mjs";
import {
  getToolSubscribers,
  planDeliveries,
  sendToolAlerts,
} from "./notify-subscribers.mjs";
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

function mockSubscribers(subscribers = audience) {
  return {
    from(table) {
      assert.equal(table, "subscribers");
      let rows = subscribers;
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
        async maybeSingle() {
          assert.ok(rows.length <= 1);
          return { data: rows[0] ?? null, error: null };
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

for (const optsOutDuringRetry of [false, true]) {
  test(
    optsOutDuringRetry
      ? "tool alerts recheck consent on retry and exclude the opt-out from completion"
      : "tool alerts skip a mid-run opt-out and exclude it from completion",
    async () => {
      const rows = audience.map((row) => ({
        ...row,
        unsubscribe_token: `token-${row.id}`,
      }));
      const optOut = rows.find(({ id }) => id === "both");
      const subscribersDb = mockSubscribers(rows);
      const deliveries = [];
      const completed = [];
      const db = {
        from(table) {
          if (table === "notification_deliveries") {
            return {
              async upsert(rows) {
                deliveries.push(...rows);
                return { error: null };
              },
            };
          }
          if (table === "sent_notifications") {
            return {
              async insert(row) {
                completed.push(row);
                return { error: null };
              },
            };
          }
          return subscribersDb.from(table);
        },
      };
      const send = test.mock.fn(async ({ to }) => {
        if (to === optOut.email) {
          assert.ok(optsOutDuringRetry);
          optOut.tool_alerts = false;
          return { error: { statusCode: 429, name: "rate_limit_exceeded" } };
        }
        if (!optsOutDuringRetry) optOut.tool_alerts = false;
        return { error: null };
      });
      const pendingTools = [
        { id: "tool-id", name: "A new tool", category: "deployment" },
      ];
      const subscribers = (await getToolSubscribers(db)).map((row) => ({
        ...row,
      }));
      const delivered = new Map();
      const plan = planDeliveries(pendingTools, subscribers, delivered);

      await sendToolAlerts(
        db,
        { emails: { send } },
        { pendingTools, subscribers, delivered, plan },
      );

      assert.deepEqual(
        send.mock.calls.map(({ arguments: [{ to }] }) => to),
        ["tools@example.test", ...(optsOutDuringRetry ? [optOut.email] : [])],
      );
      assert.deepEqual(deliveries, [
        { tool_id: "tool-id", subscriber_id: "tools" },
      ]);
      assert.deepEqual(completed, [{ tool_id: "tool-id", recipient_count: 1 }]);
    },
  );
}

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
  const editions = JSON.parse(await readFile(editionsFile, "utf8"));
  const [issue] = editions.sort((a, b) => b.date.localeCompare(a.date));
  const weekly = renderIssue(subscriber, issue);
  assert.equal(weekly.subject, issue.headline);
  assert.match(
    weekly.headers["List-Unsubscribe"],
    /api\/unsubscribe\?token=leave-token&list=newsletter/,
  );
  assert.ok(
    weekly.html.includes(`https://newsletter.awesomeintune.com/${issue.pdf}`),
  );
  assert.ok(weekly.text.includes(`/issues/${issue.date}`));
  assert.ok(weekly.html.includes(issue.radar_items[0].url));
  assert.equal(weekly.attachments, undefined);

  const legacy = editions.find(({ date }) => date === "2026-08-11");
  assert.ok(legacy);
  assert.ok(
    renderIssue(subscriber, legacy).html.includes(
      "/editions/2026-08-11/intune-weekly.pdf",
    ),
  );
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
