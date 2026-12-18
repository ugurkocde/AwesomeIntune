import { expect, test } from "@playwright/test";

test("homepage exposes the branded image to social crawlers", async ({
  request,
}) => {
  const response = await request.get("/", {
    headers: { "User-Agent": "LinkedInBot/1.0" },
  });
  expect(response.ok()).toBeTruthy();
  const head = (await response.text()).split("</head>")[0];
  const path = "/images/awesome-intune-social.png";
  const url = `https://www.awesomeintune.com${path}`;
  expect(head).toContain(`property="og:image" content="${url}"`);
  expect(head).toContain(`name="twitter:image" content="${url}"`);
  expect(head).toContain('name="twitter:card" content="summary_large_image"');

  const image = await request.get(path);
  expect(image.ok()).toBeTruthy();
  expect(image.headers()["content-type"]).toBe("image/png");
  const png = await image.body();
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
});
