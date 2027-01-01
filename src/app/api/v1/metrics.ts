import { NextResponse } from "next/server";
import { z } from "zod";
import { API_SECURITY_HEADERS } from "~/lib/api-auth";
import { supabase } from "~/lib/supabase";

const count = z.number().int().nonnegative();
const voteRows = z.array(z.object({ tool_id: z.string(), vote_count: count }));
const viewRows = z.array(z.object({ tool_id: z.string(), view_count: count }));

/** Missing rows represent no activity. A failed query must never become zero activity. */
export async function readMetrics(toolId?: string) {
  const votes = supabase.from("tool_vote_counts").select("tool_id, vote_count");
  const views = supabase.from("tool_view_counts").select("tool_id, view_count");
  if (toolId !== undefined) {
    votes.eq("tool_id", toolId);
    views.eq("tool_id", toolId);
  }
  const [voteResult, viewResult] = await Promise.all([votes, views]);
  if (voteResult.error || viewResult.error) return null;
  const voteData = voteRows.safeParse(voteResult.data);
  const viewData = viewRows.safeParse(viewResult.data);
  if (!voteData.success || !viewData.success) return null;
  return {
    votes: new Map(voteData.data.map((row) => [row.tool_id, row.vote_count])),
    views: new Map(viewData.data.map((row) => [row.tool_id, row.view_count])),
  };
}

export function metricsUnavailable() {
  return NextResponse.json(
    {
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Tool metrics are temporarily unavailable.",
      },
    },
    { status: 503, headers: API_SECURITY_HEADERS },
  );
}
