import { test, expect } from "@playwright/test";
import basetune from "../data/tools/basetune.json" with { type: "json" };

test("the directory and ideas still work with browser storage blocked", async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Storage denied", "SecurityError");
        },
      });
    }
  });
  await page.route("**/api/views", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/votes", (route) =>
    route.fulfill({
      status: route.request().method() === "GET" ? 200 : 503,
      json: {},
    }),
  );
  await page.goto("/?q=basetune#tools");
  await page
    .getByRole("button", { name: /^Upvote this tool/ })
    .first()
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Vote failed" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Details", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Basetune", exact: true }),
  ).toBeVisible();
  if (basetune.securityCheck.status === "scan_error") {
    await expect(page.getByText(/scanner could not read/)).toBeVisible();
  }
  await page.goto("/ideas");
  await page.getByRole("button", { name: "Request a tool" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("malformed searches and nonexistent tool interactions are rejected", async ({
  request,
}) => {
  for (const body of [
    "null",
    '{"query":123}',
    JSON.stringify({ query: "x".repeat(501) }),
    "{",
  ]) {
    const result = await request.post("/api/search", { data: body });
    expect(result.status()).toBe(400);
  }
  for (const route of ["votes", "views"]) {
    const result = await request.post("/api/" + route, {
      data: { toolId: "e2e-missing-tool" },
    });
    expect(result.status()).toBe(404);
  }
});

test("removing a stale local vote never invents a vote at zero", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "awesomeintune_voted_tools",
      JSON.stringify(["basetune"]),
    );
  });
  let attempts = 0;
  await page.route("**/api/views", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/votes", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: {} });
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { success: true, result: "not_voted" } });
  });
  await page.goto("/?q=basetune#tools");
  const remove = page.getByRole("button", {
    name: "Remove your upvote. 0 votes.",
  });
  await remove.click();
  await expect(page.getByText("Vote failed. Try again.")).toBeVisible();
  await expect(remove).toBeEnabled();
  await remove.click();
  await expect(
    page.getByRole("button", { name: "Upvote this tool. 0 votes." }),
  ).toBeEnabled();
  expect(attempts).toBe(2);
});
