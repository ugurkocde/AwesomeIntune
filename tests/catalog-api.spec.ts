import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import spec from "../public/openapi.json" with { type: "json" };

const base = "/api/v1";
const toolId = "intune-debug";
const testDbUrl = process.env.NEWSLETTER_TEST_DB_URL;
const testDbKey = process.env.NEWSLETTER_TEST_DB_KEY;

test("catalog endpoints require a key and never allow shared caching", async ({
  request,
}) => {
  for (const [path, methods] of Object.entries(spec.paths)) {
    if (!("get" in methods)) continue;
    const response = await request.get(path.replace("{id}", toolId));
    expect(response.status(), path).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.json()).toMatchObject({
      error: { code: "INVALID_KEY" },
    });
  }
});

test.describe("catalog database integration", () => {
  test.skip(
    !testDbKey || testDbUrl !== "http://127.0.0.1:3102",
    "Requires local PostgREST",
  );
  test.beforeEach(({}, info) => {
    test.skip(
      info.project.name.startsWith("mobile"),
      "One database fixture per run",
    );
  });

  test("keys have independent quotas and every sort returns the detail metrics", async ({
    request,
  }) => {
    const db = createClient(testDbUrl!, testDbKey!);
    const email = `e2e-catalog-${randomUUID()}@example.com`;
    const keys = [`ai_${randomUUID()}`, `ai_${randomUUID()}`];
    const hashes = keys.map((key) =>
      createHash("sha256").update(key).digest("hex"),
    );
    const voter = { p_tool_id: toolId, p_voter_id: randomUUID() };
    let insertedViews = false;

    try {
      const registrations = await Promise.all(
        hashes.map((hash, i) =>
          db
            .rpc("reserve_api_key", {
              p_email: i ? email.toUpperCase() : email,
              p_name: "Catalog E2E",
              p_key_hash: hash,
              p_key_prefix: keys[i]!.slice(0, 12),
            })
            .throwOnError(),
        ),
      );
      const primary = registrations.findIndex(({ data }) => data === true);
      expect(registrations.filter(({ data }) => data === true)).toHaveLength(1);
      const alternate = 1 - primary;
      await db
        .from("api_keys")
        .insert({
          email: `alternate-${email}`,
          name: "Catalog E2E",
          key_hash: hashes[alternate],
          key_prefix: keys[alternate]!.slice(0, 12),
          rate_limit: 1,
          requests_today: 1,
          last_used_at: "2020-01-01T12:00:00Z",
        })
        .throwOnError();
      await db
        .from("tool_view_counts")
        .insert({ tool_id: toolId, view_count: 41 })
        .throwOnError();
      insertedViews = true;
      await db
        .rpc("increment_view_count", { p_tool_id: toolId })
        .throwOnError();
      const votes = await Promise.all(
        [1, 2].map(() => db.rpc("record_vote", voter).throwOnError()),
      );
      expect(votes.map(({ data }) => data as string).sort()).toEqual([
        "already_voted",
        "voted",
      ]);

      const headers = { "X-API-Key": keys[primary]! };
      const path = `${base}/tools/${toolId}`;
      const detail = await request.get(path, { headers });
      expect(detail.status()).toBe(200);
      expect(detail.headers()["x-ratelimit-remaining"]).toBe("999");
      expect(detail.headers()["cache-control"]).toContain("no-store");
      expect(await detail.json()).toMatchObject({
        data: { id: toolId, votes: 1, views: 42 },
      });
      expect((await request.get(path)).status()).toBe(401);

      const limited = await Promise.all(
        [1, 2].map(() =>
          request.get(path, {
            headers: { Authorization: `Bearer ${keys[alternate]!}` },
          }),
        ),
      );
      expect(limited.map((r) => r.status()).sort()).toEqual([200, 429]);
      expect(
        limited.find((r) => r.ok())?.headers()["x-ratelimit-remaining"],
      ).toBe("0");
      for (const sort of ["newest", "name", "popular", "votes"]) {
        const response = await request.get(
          `${base}/tools?category=troubleshooting&limit=100&sort=${sort}`,
          { headers },
        );
        expect(response.status()).toBe(200);
        expect(response.headers()["cache-control"]).toContain("no-store");
        expect(await response.json()).toMatchObject({
          data: expect.arrayContaining([
            expect.objectContaining({ id: toolId, votes: 1, views: 42 }),
          ]),
          meta: { limit: 100, offset: 0, hasMore: false },
        });
      }
      for (const endpoint of ["categories", "stats"]) {
        const response = await request.get(`${base}/${endpoint}`, { headers });
        expect(response.status()).toBe(200);
        expect(response.headers()["cache-control"]).toContain("no-store");
        expect(await response.json()).toHaveProperty("data");
      }
      await db
        .from("api_keys")
        .update({ is_active: false })
        .eq("key_hash", hashes[primary]!)
        .throwOnError();
      expect((await request.get(path, { headers })).status()).toBe(403);
    } finally {
      await db.from("api_keys").delete().in("key_hash", hashes).throwOnError();
      await db.rpc("remove_vote", voter).throwOnError();
      if (insertedViews) {
        await db
          .from("tool_view_counts")
          .delete()
          .eq("tool_id", toolId)
          .throwOnError();
      }
    }
  });

  test("idea vote counts follow insert, deduplication and removal", async ({
    request,
  }) => {
    const db = createClient(testDbUrl!, testDbKey!);
    const id = randomUUID();
    const voter = { p_request_id: id, p_voter_id: randomUUID() };
    await db
      .from("tool_requests")
      .insert({
        id,
        title: "e2e-catalog-idea",
        description: "Local catalog test",
        github_issue_number: Date.now(),
        github_issue_url: "https://example.com/",
        status: "in_progress",
      })
      .throwOnError();
    try {
      await db
        .from("tool_request_vote_counts")
        .insert({ request_id: id, vote_count: 0 })
        .throwOnError();
      for (const [rpc, result, count] of [
        ["record_request_vote", "voted", 1],
        ["record_request_vote", "already_voted", 1],
        ["remove_request_vote", "removed", 0],
        ["remove_request_vote", "not_voted", 0],
      ] as const) {
        expect((await db.rpc(rpc, voter).throwOnError()).data).toBe(result);
        const response = await request.get("/api/ideas?status=in_progress");
        expect(response.status()).toBe(200);
        expect(await response.json()).toMatchObject({
          requests: expect.arrayContaining([
            expect.objectContaining({ id, vote_count: count }),
          ]),
        });
      }
    } finally {
      await db.from("tool_requests").delete().eq("id", id).throwOnError();
    }
  });
});
