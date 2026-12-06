import { expect, test } from "@playwright/test";
import editions from "../data/newsletter/editions.json" with { type: "json" };
import { newsletterRevision } from "../src/lib/newsletter-revision.mjs";

const newsletterHost = "newsletter.awesomeintune.com";
const mainHost = "www.awesomeintune.com";
const issue = [...editions].sort((a, b) => b.date.localeCompare(a.date))[0]!;

test("serves newsletter pages and assets through a production loopback bind", async ({
  request,
}) => {
  const options = { headers: { host: newsletterHost }, maxRedirects: 0 };
  const nonces = new Set<string>();

  for (const path of ["/", `/issues/${issue.date}`]) {
    const response = await request.get(path, options);
    expect(response.status(), path).toBe(200);
    const nonce = response
      .headers()
      ["content-security-policy"]?.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(`nonce="${nonce}"`);
    if (path === `/issues/${issue.date}`) {
      expect(body).toContain(
        `<meta name="newsletter-revision" content="${newsletterRevision(issue)}"`,
      );
    }
    nonces.add(nonce!);
  }
  expect(nonces.size).toBe(2);

  const pdf = await request.get(`/${issue.pdf}`, options);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  const feed = await request.get("/feed.xml", options);
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("application/rss+xml");
  expect(await feed.text()).toContain(
    `<link>https://${newsletterHost}/issues/${issue.date}</link>`,
  );
});

test("redirects newsletter navigation and main-site newsletter URLs in production", async ({
  request,
}) => {
  for (const [host, path, location] of [
    [
      newsletterHost,
      "/best?ref=newsletter",
      `https://${mainHost}/best?ref=newsletter`,
    ],
    [mainHost, "/newsletter?ref=main", `https://${newsletterHost}/?ref=main`],
  ] as const) {
    const response = await request.get(path, {
      headers: { host },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(location);
  }
});
