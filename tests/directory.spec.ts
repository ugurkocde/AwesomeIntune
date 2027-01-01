import { expect, test, type Page } from "@playwright/test";
import { readdirSync } from "node:fs";

const toolCount = readdirSync("data/tools").filter(
  (name) => name.endsWith(".json") && name !== "template.json",
).length;
const filteredUrl =
  "/?category=reporting&type=web-app&worksWith=ios&sort=popular&q=zzqx#tools";

test.beforeEach(async ({ page }) => {
  await page.route(
    "**/api/{views,votes,ideas/votes,subscriber-count}",
    (route) => route.fulfill({ json: {} }),
  );
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.abort(),
  );
});

async function visitDirectory(page: Page, url: string) {
  const initialized = page.waitForResponse("**/api/views");
  await page.goto(url);
  await initialized;
}

for (const reset of ["Clear all", "Clear Filters", "Clear all filters"]) {
  test(`${reset} resets search, category, type, platform and sort together`, async ({
    page,
  }) => {
    await visitDirectory(page, filteredUrl);
    await expect(page.getByText("No tools found")).toBeVisible();
    if (reset === "Clear all filters") {
      await page.getByRole("button", { name: "Filters 4" }).click();
    }
    await page.getByRole("button", { name: reset, exact: true }).click();
    await expect(page).toHaveURL("/");
    if (reset === "Clear all filters") {
      await page.getByRole("button", { name: "Apply Filters" }).click();
    }
    await expect(page.locator("#directory-search")).toHaveValue("");
    await expect(page.locator("#hero-search")).toHaveValue("");
    await expect(page.getByLabel("Sort tools")).toHaveValue("newest");
    await expect(
      page.getByText(`Showing 9 of ${toolCount} tools`),
    ).toBeVisible();
  });
}

test("filters are modal and each Works With selection is removable", async ({
  page,
}) => {
  await visitDirectory(page, "/?worksWith=ios,windows#tools");
  await page.getByRole("button", { name: "Remove iOS filter" }).click();
  await expect(page).toHaveURL("/?worksWith=windows");
  const trigger = page.getByRole("button", { name: "Filters 1" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Filters" });
  const close = dialog.getByRole("button", { name: "Close filters" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Clear all filters" }),
  ).toBeFocused();
  const section = dialog.getByRole("button", { name: "Works With" });
  await section.click();
  await expect(section).toHaveAttribute("aria-expanded", "true");
  await expect(
    dialog.getByRole("button", { name: /^Windows / }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await close.click();
  await expect(trigger).toBeFocused();
});

test("ideas distinguish service errors from empty results and restore focus on close", async ({
  page,
}) => {
  let failed = true;
  await page.route("**/api/ideas?*", (route) =>
    failed
      ? route.fulfill({ status: 500, json: { error: "Unavailable" } })
      : route.fulfill({ json: { requests: [], total: 0 } }),
  );
  await page.goto("/ideas");
  await expect(page.getByText(/couldn’t load the tool ideas/)).toBeVisible();
  await expect(page.getByText("No ideas found")).toHaveCount(0);
  failed = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No ideas found")).toBeVisible();
  await expect(page.getByLabel("Filter by status")).toBeVisible();
  await expect(page.getByLabel("Filter by category")).toBeVisible();
  await expect(page.getByLabel("Sort ideas")).toBeVisible();

  const trigger = page.getByRole("button", { name: "Request a tool" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Submit a Tool Idea" });
  await expect(
    dialog.getByRole("button", { name: "Close idea form" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("textbox").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("author fields identify the author and validate HTTPS profile links", async ({
  page,
}) => {
  await page.goto("/submit");
  await page.getByRole("button", { name: "Add Author" }).click();
  await expect(page.getByLabel("Author 2 name")).toBeVisible();
  const github = page.getByLabel("Author 2 GitHub URL");
  await github.fill("https://example.com/github.com");
  await github.blur();
  await expect(github).toHaveAccessibleDescription(
    "Enter a valid HTTPS GitHub profile URL.",
  );
  await github.fill("https://github.com/example");
  await github.blur();
  await expect(github).toHaveAttribute("aria-invalid", "false");
  await page.locator("#repoUrl").fill("http://example.com");
  await page.locator("#repoUrl").blur();
  await expect(page.getByText("Enter a valid HTTPS URL.")).toBeVisible();
});

test("developer documentation controls have names even when collapsed", async ({
  page,
}) => {
  await page.goto("/developers");
  const reference = page.getByRole("button", { name: "Reference" });
  await reference.click();
  await expect(reference).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("RATE_LIMIT_EXCEEDED")).toBeVisible();
});

test("keyboard idea voting keeps the displayed count and feedback on screen after failures", async ({
  page,
}) => {
  const idea = {
    id: "c10af162-5f28-4332-b951-320dc194ba8a",
    title: "Test idea for keyboard voting",
    description:
      "An idea returned when the separate vote count service is unavailable.",
    status: "open",
    category: "security",
    created_at: "2026-12-10T12:00:00Z",
    github_issue_url: "https://example.test/discussion",
    vote_count: 7,
  };
  await page.route("**/api/ideas?*", (route) =>
    route.fulfill({ json: { requests: [idea], total: 1 } }),
  );
  let attempts = 0;
  await page.route("**/api/ideas/votes", (route) => {
    if (route.request().method() === "POST") attempts++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/ideas");
  const button = page.getByRole("button", { name: /Vote for this idea/ });
  for (const [index, key] of ["Enter", "Space"].entries()) {
    await button.press(key);
    await expect.poll(() => attempts).toBe(index + 1);
    await expect(button).toHaveAccessibleName(/7 votes/);
    await expect(page.getByText("Vote failed. Try again.")).toBeInViewport({
      ratio: 1,
    });
  }
  await expect(page.getByRole("link", { name: idea.title })).toHaveAttribute(
    "href",
    idea.github_issue_url,
  );
});

test("catalog websites are distinguished from repositories", async ({
  page,
}) => {
  await page.goto(
    "/compare?tools=admx-web-viewer-group-policy-browser,basetune",
  );
  await expect(page.locator('a[href="https://admscope.com/"]')).toHaveText(
    "Website",
  );
  await page.goto("/tools/admx-web-viewer-group-policy-browser");
  await expect(
    page.getByRole("link", { name: "Visit Website" }),
  ).toHaveAttribute("href", "https://admscope.com/");
  await expect(
    page.getByRole("heading", { name: "Repository", exact: true }),
  ).toHaveCount(0);
});
