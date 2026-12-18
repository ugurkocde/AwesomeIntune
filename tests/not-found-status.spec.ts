import { expect, test } from "@playwright/test";

const missingPages = [
  "/tools/favoforge",
  "/tools/no-such-tool",
  "/authors/no-such-author",
  "/collections/no-such-collection",
  "/best/no-such-category",
  "/tools/category/no-such-category",
];

for (const path of missingPages) {
  test(`${path} responds with 404`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
  });
}

test("missing newsletter issues respond with 404", async ({ request }) => {
  const response = await request.get("/issues/1999-01-01", {
    headers: { host: "newsletter.awesomeintune.com" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(404);
});

test("existing detail pages still respond with 200", async ({ request }) => {
  for (const path of [
    "/tools/intunescope",
    "/best/powershell-scripts",
    "/tools/category/reporting",
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
  }
});
