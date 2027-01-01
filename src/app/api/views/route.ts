import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { supabase } from "~/lib/supabase";
import { enforceDurableRateLimit } from "~/lib/rate-limit.server";
import { getToolById } from "~/lib/tools.server";
import { getClientIp } from "~/lib/rate-limit";
import { getVoterIdentity } from "~/lib/voter-identity";

interface ToolViewCountRow {
  tool_id: string;
  view_count: number;
}

// Cache view counts to reduce database load under high traffic
let cachedCounts: Record<string, number> | null = null;
let cacheTimestamp = 0;
const CACHE_DURATION_MS = 30 * 1000; // 30 seconds cache (can be longer now since reads are fast)

// Function to fetch view counts from the counter table (pre-aggregated)
async function fetchViewCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("tool_view_counts")
    .select("tool_id, view_count");

  if (error) {
    console.error("Error fetching view counts:", error);
    throw error;
  }

  // Build counts object from counter table
  const counts: Record<string, number> = {};
  for (const row of (data as ToolViewCountRow[]) ?? []) {
    counts[row.tool_id] = row.view_count;
  }

  return counts;
}

// GET - Fetch view counts for all tools (cached)
export async function GET() {
  try {
    const now = Date.now();

    // Return cached value if still valid
    if (cachedCounts !== null && now - cacheTimestamp < CACHE_DURATION_MS) {
      return NextResponse.json(cachedCounts, {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      });
    }

    // Fetch fresh data
    const counts = await fetchViewCounts();

    // Update cache
    cachedCounts = counts;
    cacheTimestamp = now;

    return NextResponse.json(counts, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("Error in GET /api/views:", error);

    // Return cached data if available, even if stale
    if (cachedCounts !== null) {
      return NextResponse.json(cachedCounts, {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      });
    }

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// Dedupe repeat views of the same tool from the same viewer within a time
// window so a request loop cannot inflate counts
const VIEW_DEDUPE_WINDOW_MS = 5 * 60 * 1000;
const recentViews = new Map<string, number>();
let lastDedupeCleanup = Date.now();

function isDuplicateView(toolId: string, viewerKey: string): boolean {
  const now = Date.now();

  if (now - lastDedupeCleanup > VIEW_DEDUPE_WINDOW_MS) {
    lastDedupeCleanup = now;
    for (const [key, timestamp] of recentViews) {
      if (now - timestamp > VIEW_DEDUPE_WINDOW_MS) {
        recentViews.delete(key);
      }
    }
  }

  const key = `${toolId}:${viewerKey}`;
  const lastSeen = recentViews.get(key);
  if (lastSeen !== undefined && now - lastSeen < VIEW_DEDUPE_WINDOW_MS) {
    return true;
  }

  recentViews.set(key, now);
  return false;
}

// POST - Record a view for a tool using UPSERT on counter table
export async function POST(request: Request) {
  try {
    const limited = await enforceDurableRateLimit(request, "views", 60, 60 * 1000);
    if (limited) return limited;

    const body = ((await request.json().catch(() => null)) ?? {}) as { toolId?: string };
    const { toolId } = body;

    if (!toolId || typeof toolId !== "string") {
      return NextResponse.json(
        { error: "toolId is required" },
        { status: 400 }
      );
    }
    if (!getToolById(toolId)) {
      return NextResponse.json({ error: "Tool not found" }, { status: 404 });
    }


    // Identify the viewer by the signed voter cookie when present,
    // otherwise by a hash of the client IP
    const voter = getVoterIdentity(request);
    const viewerKey = voter.isNew
      ? createHash("sha256").update(getClientIp(request)).digest("hex")
      : voter.id;

    if (isDuplicateView(toolId, viewerKey)) {
      return NextResponse.json({ success: true });
    }

    const perTool = await enforceDurableRateLimit(request, "views:" + toolId, 10, VIEW_DEDUPE_WINDOW_MS);
    if (perTool) {
      recentViews.delete(`${toolId}:${viewerKey}`);
      return perTool;
    }

    // Use raw SQL for atomic increment via UPSERT
    const { error } = await supabase.rpc("increment_view_count", {
      p_tool_id: toolId,
    });

    if (error) {
      recentViews.delete(`${toolId}:${viewerKey}`);
      console.error("Error recording view:", error);
      return NextResponse.json(
        { error: "Failed to record view" },
        { status: 500 }
      );
    }

    // Update cached count immediately for this tool (optimistic update)
    if (cachedCounts !== null) {
      cachedCounts[toolId] = (cachedCounts[toolId] ?? 0) + 1;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error in POST /api/views:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
