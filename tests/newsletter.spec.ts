import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import archive from "../data/newsletter/editions.json" with { type: "json" };

const canonical = "https://newsletter.awesomeintune.com";
const newsletter = "http://newsletter.localhost:3100";
const headers = { host: "newsletter.awesomeintune.com" };
const legacyIssue = "/issues/2026-08-11";
const newestFirst = [...archive].sort((a, b) => b.date.localeCompare(a.date));
const latestIssue = newestFirst[0]!;
const testDbUrl = process.env.NEWSLETTER_TEST_DB_URL;
const testDbKey = process.env.NEWSLETTER_TEST_DB_KEY;

type TestSubscriber = {
  confirmed: boolean;
  newsletter: boolean;
  tool_alerts: boolean;
  newsletter_token: string;
  confirmation_token: string;
  unsubscribe_token: string;
  newsletter_unsubscribe_token: string;
  newsletter_opted_in_at: string | null;
  newsletter_launch_eligible: boolean;
};

test("maps the newsletter host, public assets, feeds, and canonical routes", async ({
  request,
}) => {
  const home = await request.get("/", { headers });
  expect(home.status()).toBe(200);
  const csp = home.headers()["content-security-policy"];
  const nonce = csp?.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(await home.text()).toContain(`nonce="${nonce}"`);
  expect(await home.text()).toContain(canonical);
  expect(await home.text()).toContain("plausible-init");

  const issue = await request.get(legacyIssue, { headers });
  expect(issue.status()).toBe(200);
  expect(await issue.text()).toContain(
    "MemberOf rules stop updating November 3",
  );
  expect(await issue.text()).toContain(`${canonical}${legacyIssue}`);

  for (const edition of archive) {
    const pdf = await request.get(`/${edition.pdf}`, { headers });
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }

  const other = await request.get("/best?ref=newsletter", {
    headers,
    maxRedirects: 0,
  });
  expect(other.status()).toBe(308);
  expect(other.headers().location).toBe(
    "https://www.awesomeintune.com/best?ref=newsletter",
  );

  const tools = await request.get("/tools", { headers, maxRedirects: 0 });
  expect(tools.headers().location).toBe("https://www.awesomeintune.com/tools");

  const main = await request.get("/newsletter?ref=main", {
    headers: { host: "www.awesomeintune.com" },
    maxRedirects: 0,
  });
  expect(main.status()).toBe(308);
  expect(main.headers().location).toBe(`${canonical}/?ref=main`);

  const feed = await request.get("/feed.xml", { headers });
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("application/rss+xml");
  expect(await feed.text()).toContain(
    `<link>${canonical}${legacyIssue}</link>`,
  );
  expect((await feed.text()).match(/<item>/g)).toHaveLength(archive.length);

  const sitemap = await request.get("/sitemap.xml", { headers });
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain(
    `<loc>${canonical}${legacyIssue}</loc>`,
  );

  const missing = await request.get("/issues/1900-01-01", { headers });
  expect(missing.status()).toBe(404);

  const api = await request.get("/api/confirm?list=newsletter", {
    headers,
    maxRedirects: 0,
  });
  expect(api.status()).toBe(307);
  expect(new URL(api.headers().location ?? canonical).pathname).toBe(
    "/confirm",
  );
});

test("omits signup widgets and third-party scripts from subscription links on both hosts", async ({
  page,
}) => {
  const token = randomUUID();
  const unexpectedRequests: string[] = [];
  await page.route(
    (url) =>
      url.hostname === "challenges.cloudflare.com" ||
      url.hostname === "plausible.io" ||
      url.pathname === "/api/subscriber-count",
    async (route) => {
      unexpectedRequests.push(route.request().url());
      await route.abort();
    },
  );

  for (const origin of ["http://localhost:3100", newsletter]) {
    for (const [pathname, list] of [
      ["/confirm", "tools"],
      ["/confirm", "newsletter"],
      ["/unsubscribe", "all"],
    ]) {
      const url = `${origin}${pathname}?token=${token}&list=${list}`;
      const response = await page.goto(url, { waitUntil: "networkidle" });
      expect(response?.status()).toBe(200);
      await expect(
        page.locator("footer").getByRole("textbox", { name: "Email address" }),
      ).toHaveCount(0);
      await expect(
        page.locator(
          'script[src*="challenges.cloudflare.com"], script[src*="plausible.io"], #plausible-init',
        ),
      ).toHaveCount(0);
      expect(unexpectedRequests, url).toEqual([]);
    }
  }
});

test("labels the floating signup as tool alerts", async ({ page }) => {
  const turnstileScript = "https://challenges.cloudflare.com/turnstile/**";
  await page.route(turnstileScript, (route) => route.abort());
  await page.route("https://plausible.io/**", (route) => route.abort());
  await page.route("**/api/subscriber-count", (route) =>
    route.fulfill({ json: { count: 0 } }),
  );

  const challengeRequest = testDbUrl
    ? undefined
    : page.waitForRequest(turnstileScript);
  await page.goto("/");
  await challengeRequest;
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(
    page.getByRole("button", { name: "Subscribe to tool alerts", exact: true }),
  ).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`shows the issue archive and issue at the ${theme} theme breakpoint`, async ({
    page,
  }, testInfo) => {
    const width = testInfo.project.name.startsWith("desktop") ? 1440 : 390;
    const screenshotDir = process.env.NEWSLETTER_SCREENSHOT_DIR;

    await page.setViewportSize({ width, height: width === 1440 ? 1050 : 844 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto(newsletter);

    await expect(
      page.getByRole("heading", {
        name: "Awesome Intune Newsletter",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Sponsors", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Sponsor an issue" }),
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Email address" }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "Subscribe", exact: true }),
    ).toBeVisible();

    const featuredIssue = page.getByRole("region", {
      name: latestIssue.headline,
      exact: true,
    });
    await expect(featuredIssue.locator("time")).toHaveAttribute(
      "datetime",
      latestIssue.date,
    );
    const recentIssues = page.getByRole("region", {
      name: "Recent issues",
      exact: true,
    });
    const issueLists = recentIssues.getByRole("list");
    await expect(issueLists).toHaveCount(2);
    for (const [index, issues] of [
      newestFirst.slice(1, 5),
      newestFirst.slice(5),
    ].entries()) {
      expect(
        await issueLists
          .nth(index)
          .locator("time")
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("datetime")),
          ),
      ).toEqual(issues.map(({ date }) => date));
    }
    await expect(
      page.getByText("Published as Intune Weekly", { exact: true }),
    ).toHaveCount(
      archive.filter(({ brand }) => brand === "Intune Weekly").length,
    );
    await expect(
      featuredIssue.getByRole("link", { name: "Download PDF", exact: true }),
    ).toHaveAttribute("href", `/${latestIssue.pdf}`);
    const pdfLinks = issueLists.getByRole("link", { name: /^Download PDF/ });
    await expect(pdfLinks).toHaveCount(archive.length - 1);
    expect(
      await pdfLinks.evaluateAll((links) =>
        links.map((link) => link.getAttribute("href")),
      ),
    ).toEqual(newestFirst.slice(1).map(({ pdf }) => `/${pdf}`));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect
      .poll(() =>
        featuredIssue
          .getByRole("img", {
            name: `Cover of issue ${latestIssue.edition_no}`,
          })
          .evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
      )
      .toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);

    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({
        path: path.join(screenshotDir, `landing-${width}-${theme}.png`),
        fullPage: true,
        animations: "disabled",
        style: "nextjs-portal { display: none; }",
      });
    }

    const readIssue = featuredIssue.getByRole("link", {
      name: "Read issue",
      exact: true,
    });
    await expect(readIssue).toHaveAttribute("href", legacyIssue);
    await readIssue.click();

    await expect(
      page.getByRole("heading", { name: "On the radar" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "MemberOf rules stop updating November 3",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Microsoft: Message Center" }).first(),
    ).toHaveAttribute("href", "https://mc.merill.net/message/MC1448379");
    await expect(
      page.getByRole("link", { name: "Download PDF" }),
    ).toHaveAttribute("href", "/editions/2026-08-11/intune-weekly.pdf");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);

    if (screenshotDir) {
      await page.screenshot({
        path: path.join(screenshotDir, `issue-${width}-${theme}.png`),
        fullPage: true,
        animations: "disabled",
        style: "nextjs-portal { display: none; }",
      });
    }
  });
}

test.describe("subscription database integration", () => {
  test.skip(
    !testDbUrl || !testDbKey,
    "Requires a migrated, isolated local PostgREST test database.",
  );

  test("requires button confirmation for each list and supports per-list unsubscribe", async ({
    page,
    request,
  }, testInfo) => {
    const db = createClient(testDbUrl!, testDbKey!);
    const email = `newsletter-${randomUUID()}@example.test`;
    const toolEmail = `tools-${randomUUID()}@example.test`;
    const forwarded = {
      "x-forwarded-for": `2001:db8::${randomUUID().slice(0, 4)}`,
    };

    async function subscriber(address: string) {
      const result = await db
        .from("subscribers")
        .select("*")
        .eq("email", address)
        .maybeSingle<TestSubscriber>();
      expect(result.error).toBeNull();
      return result.data;
    }

    try {
      await page.setExtraHTTPHeaders(forwarded);
      await page.goto(newsletter);
      await page
        .getByRole("textbox", { name: "Email address" })
        .fill(email.toUpperCase());
      await page
        .getByRole("button", { name: "Subscribe", exact: true })
        .click();
      await expect(
        page.getByText("Please check your email to confirm."),
      ).toBeVisible();

      const pending = await subscriber(email);
      expect(pending).toMatchObject({
        newsletter: true,
        tool_alerts: false,
        confirmed: false,
        newsletter_opted_in_at: null,
      });

      const optIn = new URL("/confirm", newsletter);
      optIn.search = new URLSearchParams({
        list: "newsletter",
        token: pending!.newsletter_token,
      }).toString();
      const emailResponse = await request.get(
        `http://127.0.0.1:3103/emails?recipient=${encodeURIComponent(email)}`,
      );
      const captured = (await emailResponse.json()) as { html: string }[];
      expect(captured).toHaveLength(1);
      expect(captured[0]?.html).toContain(
        optIn.pathname + "?token=" + pending!.newsletter_token,
      );

      await page.goto(optIn.href);
      expect(await subscriber(email)).toEqual(pending);
      await page.getByRole("button", { name: "Confirm subscription" }).click();
      await expect(
        page.getByRole("heading", { name: "Subscription confirmed" }),
      ).toBeVisible();
      expect(await subscriber(email)).toMatchObject({
        newsletter: true,
        tool_alerts: false,
        confirmed: true,
        newsletter_opted_in_at: expect.any(String),
      });

      for (const address of [email, toolEmail]) {
        const response = await request.post("/api/subscribe", {
          headers: forwarded,
          data: { email: ` ${address.toUpperCase()} ` },
        });
        expect(response.status()).toBe(200);
      }
      const toolsPending = await subscriber(toolEmail);
      expect(toolsPending).toMatchObject({
        newsletter: false,
        tool_alerts: true,
        confirmed: false,
      });
      expect(await subscriber(email)).toMatchObject({
        newsletter: true,
        tool_alerts: false,
        confirmed: true,
      });

      await page.goto(
        `http://localhost:3100/api/confirm?token=${pending!.confirmation_token}`,
      );
      expect(await subscriber(email)).toMatchObject({
        newsletter: true,
        tool_alerts: false,
        confirmed: true,
      });
      await page.getByRole("button", { name: "Confirm subscription" }).click();
      await expect(
        page.getByRole("heading", { name: "Subscription confirmed" }),
      ).toBeVisible();
      expect(await subscriber(email)).toMatchObject({
        newsletter: true,
        tool_alerts: true,
      });

      for (const list of ["newsletter", "tools"]) {
        const response = await request.post("/api/subscribe", {
          headers: forwarded,
          data: { email, list },
        });
        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({
          success: true,
          message: "Please check your email to confirm.",
        });
      }
      const afterRepeatSignups = await request.get(emailResponse.url());
      const messages = (await afterRepeatSignups.json()) as { html: string }[];
      expect(messages).toHaveLength(2);
      expect(messages[1]?.html).toContain(pending!.confirmation_token);

      const undo = new URL("/api/unsubscribe", newsletter);
      undo.search = new URLSearchParams({
        token: pending!.newsletter_unsubscribe_token,
        list: "newsletter",
      }).toString();
      await page.goto(undo.href);
      expect(await subscriber(email)).toMatchObject({
        newsletter: true,
        tool_alerts: true,
      });
      await expect(
        page.getByRole("option", { name: "new tool alerts" }),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Unsubscribe", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Unsubscribe request processed" }),
      ).toBeVisible();
      expect(await subscriber(email)).toMatchObject({
        newsletter: false,
        tool_alerts: true,
        newsletter_opted_in_at: null,
      });

      await page.goto(optIn.href);
      await page.getByRole("button", { name: "Confirm subscription" }).click();
      await expect(
        page.getByText("This confirmation link is invalid or has expired.", {
          exact: false,
        }),
      ).toBeVisible();
      expect(await subscriber(email)).toMatchObject({
        newsletter: false,
        tool_alerts: true,
      });

      const oneClick = await request.post(
        `/api/unsubscribe?token=${pending!.unsubscribe_token}`,
        {
          form: { "List-Unsubscribe": "One-Click" },
        },
      );
      expect(oneClick.status()).toBe(200);
      expect(await subscriber(email)).toBeNull();

      const all = await request.post("/api/unsubscribe", {
        data: { token: toolsPending!.unsubscribe_token, list: "all" },
      });
      expect(all.status()).toBe(200);
      expect(await subscriber(toolEmail)).toBeNull();
    } finally {
      const cleanup = await db
        .from("subscribers")
        .delete()
        .in("email", [email, toolEmail]);
      expect(cleanup.error, testInfo.project.name).toBeNull();
    }
  });

  for (const list of ["newsletter", "tools"] as const) {
    const isNewsletter = list === "newsletter";
    const tokenColumn = isNewsletter
      ? "newsletter_unsubscribe_token"
      : "unsubscribe_token";
    const otherTokenColumn = isNewsletter
      ? "unsubscribe_token"
      : "newsletter_unsubscribe_token";
    const listColumn = isNewsletter ? "newsletter" : "tool_alerts";
    const otherListColumn = isNewsletter ? "tool_alerts" : "newsletter";
    const otherList = isNewsletter ? "tools" : "newsletter";
    const otherConfirmationColumn = isNewsletter
      ? "confirmation_token"
      : "newsletter_token";

    test(`repeating a ${list} unsubscribe preserves pending and confirmed consent`, async ({
      request,
    }) => {
      const db = createClient(testDbUrl!, testDbKey!);
      const email = `resubscribe-${randomUUID()}@example.test`;

      async function readSubscriber() {
        const { data, error } = await db
          .from("subscribers")
          .select("*")
          .eq("email", email)
          .maybeSingle<TestSubscriber>();
        expect(error).toBeNull();
        return data;
      }

      async function unsubscribe(token: string, target: string) {
        const response = await request.post("/api/unsubscribe", {
          data: { token, list: target },
        });
        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({ success: true });
      }

      async function oneClick(token: string) {
        const response = await request.post(
          `/api/unsubscribe?token=${token}&list=${list}`,
          { form: { "List-Unsubscribe": "One-Click" } },
        );
        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({ success: true });
      }

      try {
        const { data: subscriber, error } = await db
          .from("subscribers")
          .insert({
            email,
            confirmed: true,
            tool_alerts: true,
            newsletter: true,
            newsletter_launch_eligible: true,
          })
          .select("*")
          .single<TestSubscriber>();
        expect(error).toBeNull();

        const oldToken = subscriber![tokenColumn];
        const otherToken = subscriber![otherTokenColumn];
        expect(oldToken).not.toBe(otherToken);
        await unsubscribe(oldToken, otherList);
        expect(await readSubscriber()).toEqual(subscriber);

        await oneClick(oldToken);
        const left = await readSubscriber();
        expect(left).toMatchObject({
          [listColumn]: false,
          [otherListColumn]: true,
          [otherTokenColumn]: otherToken,
          [otherConfirmationColumn]: subscriber![otherConfirmationColumn],
          newsletter_launch_eligible: !isNewsletter,
        });
        const newToken = left![tokenColumn];
        expect(newToken).not.toBe(oldToken);

        const pending = await db.rpc("request_subscription", {
          p_email: email,
          p_list: list,
        });
        expect(pending.error).toBeNull();
        const pendingToken: unknown = pending.data;
        if (typeof pendingToken !== "string") {
          throw new Error("Expected a pending confirmation token.");
        }
        const pendingSubscriber = await readSubscriber();
        await unsubscribe(oldToken, list);
        await unsubscribe(oldToken, "all");
        expect(await readSubscriber()).toEqual(pendingSubscriber);

        const confirmed = await db.rpc("confirm_subscription", {
          p_token: pendingToken,
          p_list: list,
        });
        expect(confirmed.error).toBeNull();
        expect(confirmed.data).toBe(true);

        const rejoined = await readSubscriber();
        expect(rejoined).toMatchObject({
          [listColumn]: true,
          [otherListColumn]: true,
          [tokenColumn]: newToken,
        });
        await oneClick(oldToken);
        await unsubscribe(oldToken, "all");
        expect(await readSubscriber()).toEqual(rejoined);

        await unsubscribe(otherToken, otherList);
        expect(await readSubscriber()).toMatchObject({ [listColumn]: true });
        await oneClick(newToken);
        expect(await readSubscriber()).toBeNull();
        await oneClick(newToken);
        expect(await readSubscriber()).toBeNull();
      } finally {
        const cleanup = await db
          .from("subscribers")
          .delete()
          .eq("email", email);
        expect(cleanup.error).toBeNull();
      }
    });

    test(`a ${list} unsubscribe link can stop all email`, async ({ page }) => {
      const db = createClient(testDbUrl!, testDbKey!);
      const email = `unsubscribe-all-${randomUUID()}@example.test`;

      try {
        const { data, error } = await db
          .from("subscribers")
          .insert({ email, confirmed: true, newsletter: true })
          .select("*")
          .single<TestSubscriber>();
        expect(error).toBeNull();

        const link = new URL(
          "/unsubscribe",
          isNewsletter ? newsletter : "http://localhost:3100",
        );
        link.search = new URLSearchParams({
          token: data![tokenColumn],
          list,
        }).toString();
        await page.goto(link.href);
        const choice = page.getByRole("combobox", { name: "Stop receiving" });
        await expect(choice).toHaveValue(list);
        await expect(choice.getByRole("option")).toHaveCount(2);
        await choice.selectOption("all");
        await page.getByRole("button", { name: "Unsubscribe" }).click();
        await expect(
          page.getByRole("heading", { name: "Unsubscribe request processed" }),
        ).toBeVisible();

        const removed = await db
          .from("subscribers")
          .select("id")
          .eq("email", email)
          .maybeSingle();
        expect(removed.error).toBeNull();
        expect(removed.data).toBeNull();
      } finally {
        const cleanup = await db
          .from("subscribers")
          .delete()
          .eq("email", email);
        expect(cleanup.error).toBeNull();
      }
    });
  }

  test("the subscription RPC reuses legacy mixed-case email identities", async () => {
    const db = createClient(testDbUrl!, testDbKey!);
    const email = `legacy-${randomUUID()}@example.test`;
    try {
      const { data: legacy, error } = await db
        .from("subscribers")
        .insert({
          email: email.toUpperCase(),
          confirmed: true,
          newsletter: true,
        })
        .select("id, newsletter_unsubscribe_token")
        .single<{
          id: string;
          newsletter_unsubscribe_token: string;
        }>();
      expect(error).toBeNull();

      const duplicate = await db.from("subscribers").insert({ email });
      expect(duplicate.error?.code).toBe("23505");

      const signup = await db.rpc("request_subscription", {
        p_email: ` ${email.toUpperCase()} `,
        p_list: "newsletter",
      });
      expect(signup.error).toBeNull();
      expect(signup.data).toBeNull();

      const updated = await db
        .from("subscribers")
        .select("id, email")
        .ilike("email", email);
      expect(updated.error).toBeNull();
      expect(updated.data).toEqual([{ id: legacy!.id, email }]);

      const optOut = await db.rpc("unsubscribe_from_list", {
        p_token: legacy!.newsletter_unsubscribe_token,
        p_list: "newsletter",
      });
      expect(optOut.error).toBeNull();
      const subscribed = await db
        .from("subscribers")
        .select("id")
        .ilike("email", email)
        .eq("newsletter", true);
      expect(subscribed.error).toBeNull();
      expect(subscribed.data).toEqual([]);
    } finally {
      const cleanup = await db
        .from("subscribers")
        .delete()
        .ilike("email", email);
      expect(cleanup.error).toBeNull();
    }
  });

  test("rate limits signup using the database", async ({ request }) => {
    const db = createClient(testDbUrl!, testDbKey!);
    const address = `2001:db8::${randomUUID().slice(0, 4)}`;
    const headers = { "x-forwarded-for": address };

    for (let index = 0; index < 5; index++) {
      const response = await request.post("/api/subscribe", {
        headers,
        data: {},
      });
      expect(response.status()).toBe(400);
    }

    const blocked = await request.post("/api/subscribe", { headers, data: {} });
    expect(blocked.status()).toBe(429);
    const count = await db
      .from("api_rate_limits")
      .select("count")
      .eq("bucket", `subscribe:${address}`)
      .single();
    expect(count.error).toBeNull();
    expect(count.data).toEqual({ count: 6 });
  });
});
