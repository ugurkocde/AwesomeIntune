import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { newsletterRevision } from "../src/lib/newsletter-revision.mjs";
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
  runNewsletterDelivery,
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

function mockSubscribers(subscribers = audience, getError = () => null) {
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
            error: getError(),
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
      const send = test.mock.fn(async ({ to, html, text, headers }) => {
        const subscriber = rows.find(({ email }) => email === to);
        const query = `token=${subscriber.unsubscribe_token}&list=tools`;
        assert.ok(headers["List-Unsubscribe"].includes(`/api/unsubscribe?${query}`));
        assert.ok(html.includes(`/unsubscribe?${query}`));
        assert.match(
          html,
          /I also write a weekly Intune newsletter\. If you want it, you can subscribe at <a href="https:\/\/newsletter\.awesomeintune\.com"[^>]*>newsletter\.awesomeintune\.com<\/a>\.[\s\S]*You are receiving this because you subscribed to new tool alerts\./,
        );
        assert.ok(
          text.includes(
            "I also write a weekly Intune newsletter. If you want it, you can subscribe at https://newsletter.awesomeintune.com.\n\nYou are receiving this because you subscribed to new tool alerts.",
          ),
        );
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
    [...audience, { id: "second-row", email: " PENDING@example.test " }],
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

for (const campaign of [
  {
    label: "weekly issue",
    deliveryId: "newsletter:2026-12-08",
    getRecipients: getNewsletterRecipients,
    recipientId: "newsletter",
    consentField: "newsletter",
  },
  {
    label: "launch announcement",
    deliveryId: "campaign:newsletter-launch",
    getRecipients: getAnnouncementRecipients,
    recipientId: "tools",
    consentField: "tool_alerts",
  },
]) {
  for (const [label, failure, keepClaim, lookupFails] of [
    ["handles an opt-out before the first attempt", null, false, false],
    [
      "handles an opt-out during rate-limit backoff",
      { statusCode: 429 },
      false,
      false,
    ],
    [
      "handles an opt-out after an uncertain attempt",
      { statusCode: 503 },
      true,
      false,
    ],
    ["handles a lookup failure before the first attempt", null, false, true],
    [
      "handles a lookup failure after a rejected attempt",
      { statusCode: 429 },
      false,
      true,
    ],
    [
      "handles a lookup failure after an uncertain attempt",
      { statusCode: 503 },
      true,
      true,
    ],
  ]) {
    test(`${campaign.label} ${label}`, async () => {
      const { deliveryId, getRecipients, recipientId, consentField } = campaign;
      const recipient = { ...audience.find(({ id }) => id === recipientId) };
      const other = { ...recipient, id: "other", email: "other@example.test" };
      let lookupError = null;
      const subscribers = mockSubscribers(
        [recipient, other],
        () => lookupError,
      );
      const key = recipientKey(deliveryId, recipient.email);
      const claims = new Map();
      const blockConsent = () => {
        if (lookupFails) lookupError = { message: "Database unavailable" };
        else recipient[consentField] = false;
      };

      const supabase = {
        from(table) {
          if (table === "subscribers") return subscribers.from(table);
          if (table === "notification_deliveries") {
            return {
              select() {
                return this;
              },
              in(column, values) {
                assert.equal(column, "tool_id");
                assert.deepEqual(values, [deliveryId]);
                return this;
              },
              order() {
                return this;
              },
              async range() {
                return {
                  data: [{ tool_id: deliveryId, subscriber_id: other.id }],
                  error: null,
                };
              },
            };
          }
          assert.equal(table, "newsletter_send_claims");
          return {
            select() {
              return this;
            },
            order() {
              return this;
            },
            async range() {
              return { data: [], error: null };
            },
            delete() {
              return this;
            },
            eq(column, value) {
              assert.equal(
                value,
                { delivery_id: deliveryId, recipient_key: key }[column],
              );
              return this;
            },
            async is(column, value) {
              assert.equal(column, "sent_at");
              assert.equal(value, null);
              assert.equal(claims.get(key), null);
              claims.delete(key);
              return { error: null };
            },
          };
        },
        async rpc(name, args) {
          assert.equal(name, "claim_newsletter_send");
          assert.deepEqual(args, {
            p_delivery_id: deliveryId,
            p_recipient_key: key,
            p_subscriber_id: recipientId,
          });
          claims.set(key, null);
          if (!failure) blockConsent();
          return { data: true, error: null };
        },
      };

      const send = test.mock.fn(async (payload, options) => {
        assert.deepEqual(payload, { to: recipient.email });
        assert.deepEqual(options, { idempotencyKey: key });
        blockConsent();
        return { error: failure };
      });
      const run = runNewsletterDelivery({
        deliveryId,
        send: true,
        getRecipients,
        render: ({ email }) => ({ to: email }),
        clients: { supabase, resend: { emails: { send } } },
      });

      if (keepClaim || lookupFails)
        await assert.rejects(run, /1 delivery attempt.*need verification/);
      else await run;
      assert.equal(send.mock.callCount(), failure ? 1 : 0);
      assert.equal(claims.get(key), keepClaim ? null : undefined);
    });
  }
}

test("email links use list-specific unsubscribe and the signup page", async () => {
  const subscriber = {
    ...audience[0],
    unsubscribe_token: "leave-tools-token",
    newsletter_unsubscribe_token: "leave-newsletter-token",
    newsletter_token: "confirm-token",
  };
  const message = renderAnnouncement(subscriber);
  assert.match(
    message.text,
    /newsletter\.awesomeintune\.com\/confirm\?token=confirm-token&list=newsletter/,
  );
  assert.match(
    message.headers["List-Unsubscribe"],
    /api\/unsubscribe\?token=leave-tools-token&list=tools/,
  );
  assert.match(message.text, /\/unsubscribe\?token=leave-tools-token&list=tools/);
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
    /api\/unsubscribe\?token=leave-newsletter-token&list=newsletter/,
  );
  assert.match(
    weekly.text,
    /\/unsubscribe\?token=leave-newsletter-token&list=newsletter/,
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

const pdfFile = new URL(
  "../public/newsletter/editions/2026-08-11/intune-weekly.pdf",
  import.meta.url,
);
const publishedPdf = await readFile(pdfFile);
const pendingIssue = {
  brand: "Awesome Intune",
  date: "2026-12-08",
  headline: "This week in Intune",
  pdf: "editions/2026-12-08/awesome-intune-newsletter.pdf",
  pdf_sha256: createHash("sha256").update(publishedPdf).digest("hex"),
};
const issuePageUrl = "https://newsletter.awesomeintune.com/issues/2026-12-08";
const issuePdfUrl =
  "https://newsletter.awesomeintune.com/editions/2026-12-08/awesome-intune-newsletter.pdf";

function issueHtml(issue) {
  return `<meta name="newsletter-revision" content="${newsletterRevision(issue)}"/>`;
}

test("the revision includes the PDF path, PDF digest, and optional timeline", () => {
  const revision = newsletterRevision(pendingIssue);
  assert.equal(newsletterRevision(structuredClone(pendingIssue)), revision);
  for (const change of [
    { pdf: "editions/2026-12-08/replacement.pdf" },
    { pdf_sha256: "a".repeat(64) },
    { timeline_items: [] },
    { timeline_items: [{ date: "2026-12-09", title: "A deadline" }] },
  ]) {
    assert.notEqual(
      newsletterRevision({ ...pendingIssue, ...change }),
      revision,
    );
  }
});

test("waits for the intended issue revision and exact PDF bytes", async () => {
  const priorIssue = { ...pendingIssue, pdf_sha256: "a".repeat(64) };
  const responses = [
    new Response(issueHtml(priorIssue)),
    new Response(publishedPdf),
    new Error("temporary network error"),
    new Response(publishedPdf),
    new Response(issueHtml(pendingIssue)),
    new Response(null, { status: 404 }),
    new Response(issueHtml(pendingIssue)),
    new Response("Stale PDF"),
    new Response(issueHtml(pendingIssue)),
    new Response(publishedPdf),
  ];
  const fetch = test.mock.fn(async () => {
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  });

  await waitForPublishedIssue(pendingIssue, {
    fetch,
    pdfFile,
    attempts: 5,
    intervalMs: 0,
  });

  assert.deepEqual(
    fetch.mock.calls.map(({ arguments: [url, options] }) => [
      url,
      options.method,
      options.redirect,
    ]),
    Array.from({ length: 5 }, () => [
      [issuePageUrl, "GET", "manual"],
      [issuePdfUrl, "GET", "manual"],
    ]).flat(),
  );
});

test("fails when the PDF response remains stale despite returning 200", async () => {
  await assert.rejects(
    waitForPublishedIssue(pendingIssue, {
      pdfFile,
      fetch: async (url) =>
        new Response(
          url === issuePageUrl ? issueHtml(pendingIssue) : "Stale PDF",
        ),
      attempts: 1,
    }),
    /expected PDF SHA-256 [a-f0-9]{64}, got [a-f0-9]{64}/,
  );
});

test("rejects a local PDF digest mismatch before polling publication", async () => {
  const fetch = test.mock.fn();
  await assert.rejects(
    waitForPublishedIssue(
      { ...pendingIssue, pdf_sha256: "a".repeat(64) },
      { fetch, pdfFile },
    ),
    /Local PDF for issue 2026-12-08 has SHA-256 [a-f0-9]{64}, expected a{64}/,
  );
  assert.equal(fetch.mock.callCount(), 0);
});

test("requires a PDF digest for new issues before polling publication", async () => {
  const fetch = test.mock.fn();
  for (const issue of [
    pendingIssue,
    {
      ...pendingIssue,
      brand: "Intune Weekly",
      pdf: "editions/2026-12-08/intune-weekly.pdf",
    },
    {
      ...pendingIssue,
      date: "2026-08-11",
      pdf: "editions/2026-08-11/awesome-intune-newsletter.pdf",
    },
  ]) {
    await assert.rejects(
      waitForPublishedIssue(
        { ...issue, pdf_sha256: undefined },
        { fetch, pdfFile },
      ),
      { message: `Issue ${issue.date} is missing pdf_sha256.` },
    );
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("rejects unknown brands before polling publication with or without a digest", async () => {
  const fetch = test.mock.fn();
  for (const pdf_sha256 of [undefined, pendingIssue.pdf_sha256]) {
    await assert.rejects(
      waitForPublishedIssue(
        { ...pendingIssue, brand: "Awesome Intune Newsletter", pdf_sha256 },
        { fetch, pdfFile },
      ),
      /Invalid brand for issue 2026-12-08: Awesome Intune Newsletter/,
    );
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("uses a HEAD request for imported editions without a PDF digest", async () => {
  const editionsFile = new URL(
    "../data/newsletter/editions.json",
    import.meta.url,
  );
  const editions = JSON.parse(await readFile(editionsFile, "utf8"));
  const imported = editions.filter(
    ({ brand, pdf_sha256 }) =>
      brand === "Intune Weekly" && pdf_sha256 === undefined,
  );
  assert.equal(imported.length, 16);
  for (const issue of imported) {
    const fetch = test.mock.fn(
      async (_url, { method }) =>
        new Response(method === "GET" ? issueHtml(issue) : null),
    );
    await waitForPublishedIssue(issue, { fetch, attempts: 1 });
    assert.equal(fetch.mock.calls[1].arguments[1].method, "HEAD");
  }
});

test("fails when the issue page and PDF return 200 without a revision marker", async () => {
  await assert.rejects(
    waitForPublishedIssue(pendingIssue, {
      pdfFile,
      fetch: async () => new Response("Existing issue"),
      attempts: 1,
    }),
    /expected newsletter revision [a-f0-9]{64}/,
  );
});

test("fails after the last check if an issue link is unavailable", async () => {
  const fetch = test.mock.fn(async (url) => ({
    status: url === issuePageUrl ? 204 : 302,
  }));
  await assert.rejects(
    waitForPublishedIssue(pendingIssue, {
      fetch,
      pdfFile,
      attempts: 2,
      intervalMs: 0,
    }),
    {
      message: `Issue ${pendingIssue.date} is still unavailable after 2 checks: ${issuePageUrl} (HTTP 204), ${issuePdfUrl} (HTTP 302)`,
    },
  );
  assert.equal(fetch.mock.callCount(), 4);
});

test("the publisher revision command and sender agree on the checked-out issue", async () => {
  const index = new URL("../data/newsletter/editions.json", import.meta.url);
  const [issue] = JSON.parse(await readFile(index, "utf8"));
  const revisionCommand = fileURLToPath(
    new URL("./get-newsletter-revision.mjs", import.meta.url),
  );
  const sendCommand = fileURLToPath(
    new URL("./send-newsletter.mjs", import.meta.url),
  );
  const revision = execFileSync(
    process.execPath,
    [revisionCommand, issue.date],
    { encoding: "utf8" },
  ).trim();
  assert.equal(revision, newsletterRevision(issue));

  const replacementRevision = newsletterRevision({
    ...issue,
    headline: "Replacement headline",
  });
  const rejected = spawnSync(
    process.execPath,
    [
      sendCommand,
      "--date",
      issue.date,
      "--revision",
      replacementRevision,
      "--send",
    ],
    {
      encoding: "utf8",
      env: {},
      timeout: 5000,
    },
  );
  assert.equal(rejected.status, 1);
  assert.match(
    rejected.stderr,
    new RegExp(`has revision ${revision}, expected ${replacementRevision}`),
  );
  assert.equal(rejected.stdout, "");

  const matching = spawnSync(
    process.execPath,
    [sendCommand, "--date", issue.date, "--revision", revision],
    {
      encoding: "utf8",
      env: {},
      timeout: 5000,
    },
  );
  assert.equal(matching.status, 1);
  assert.match(
    matching.stderr,
    /Missing required Supabase or Resend environment variables/,
  );
});

test("tool alerts exclude older tools and suppress only a definite recipient rejection", async () => {
  const subscriber = {
    ...audience[0],
    unsubscribe_token: "fixture",
    tool_alerts_opted_in_at: "2026-10-12T12:00:00Z",
  };
  const pendingTools = [
    { id: "older", dateAdded: "2026-10-11", category: "other", name: "Older" },
    { id: "new", dateAdded: "2026-10-12", category: "other", name: "New" },
  ];
  const subscribers = [subscriber];
  const delivered = new Map();
  const plan = planDeliveries(pendingTools, subscribers, delivered);
  assert.deepEqual(plan[0].tools.map(({ id }) => id), ["new"]);
  const completed = [];
  const db = {
    from(table) {
      if (table === "sent_notifications") {
        return { insert(row) { completed.push(row); return { error: null }; } };
      }
      const query = mockSubscribers(subscribers).from(table);
      query.update = (values) => {
        Object.assign(subscriber, values);
        return query;
      };
      return query;
    },
  };
  const error = { name: "validation_error", statusCode: 422, message: "Invalid sender" };
  const resend = { emails: { send: async () => ({ error }) } };
  const run = () => sendToolAlerts(db, resend, { pendingTools, subscribers, delivered, plan });
  await assert.rejects(run, /will retry/);
  assert.equal(subscriber.tool_alerts_rejected_at, undefined);
  assert.deepEqual(completed, [{ tool_id: "older", recipient_count: 0 }]);
  pendingTools.shift();
  error.message = "Invalid `to` field";
  await run();
  assert.ok(subscriber.tool_alerts_rejected_at);
  assert.deepEqual(await getToolSubscribers(db), []);
  assert.equal(subscriber.tool_alerts, true);
  assert.equal(delivered.size, 0);
  assert.deepEqual(completed.at(-1), { tool_id: "new", recipient_count: 0 });
});
