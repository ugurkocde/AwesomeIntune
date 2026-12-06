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

test("omits analytics scripts from subscription links on both hosts", async ({
  request,
}) => {
  const token = randomUUID();
  for (const host of ["www.awesomeintune.com", "newsletter.awesomeintune.com"]) {
    for (const [pathname, list] of [
      ["/confirm", "tools"],
      ["/confirm", "newsletter"],
      ["/unsubscribe", "all"],
    ]) {
      const response = await request.get(
        `${pathname}?token=${token}&list=${list}`,
        { headers: { host } },
      );
      expect(response.status()).toBe(200);
      expect(
        (await response.text()).match(/plausible\.io\/js\/|plausible-init/g),
        `${host}${pathname} for the ${list} list`,
      ).toBeNull();
    }
  }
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
    ).toBeEnabled();

    const archiveRegion = page.getByRole("region", { name: "Issue archive" });
    expect(
      await archiveRegion
        .locator("time")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("datetime")),
        ),
    ).toEqual(newestFirst.map(({ date }) => date));
    await expect(
      archiveRegion.getByText("Published as Intune Weekly", { exact: true }),
    ).toHaveCount(
      archive.filter(({ brand }) => brand === "Intune Weekly").length,
    );
    const pdfLinks = archiveRegion.getByRole("link", { name: "Download PDF" });
    await expect(pdfLinks).toHaveCount(archive.length);
    expect(
      await pdfLinks.evaluateAll((links) =>
        links.map((link) => link.getAttribute("href")),
      ),
    ).toEqual(newestFirst.map(({ pdf }) => `/${pdf}`));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect
      .poll(() =>
        page
          .getByRole("img", { name: `${latestIssue.brand} issue cover` })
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

    await archiveRegion.locator(`a[href="${legacyIssue}"]`).click();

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

const testDbUrl = process.env.NEWSLETTER_TEST_DB_URL;
const testDbKey = process.env.NEWSLETTER_TEST_DB_KEY;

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
        .maybeSingle();
      expect(result.error).toBeNull();
      return result.data as {
        confirmed: boolean;
        newsletter: boolean;
        tool_alerts: boolean;
        newsletter_token: string;
        confirmation_token: string;
        unsubscribe_token: string;
        newsletter_opted_in_at: string | null;
      } | null;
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
        token: pending!.unsubscribe_token,
        list: "newsletter",
      }).toString();
      await page.goto(undo.href);
      expect(await subscriber(email)).toMatchObject({
        newsletter: true,
        tool_alerts: true,
      });
      await page
        .getByRole("button", { name: "Unsubscribe", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "You are unsubscribed" }),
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
        `/api/unsubscribe?token=${pending!.unsubscribe_token}&list=tools`,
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
        .select("id, unsubscribe_token")
        .single<{
          id: string;
          unsubscribe_token: string;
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
        p_token: legacy!.unsubscribe_token,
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
