import { getApiSecurityStatus } from "~/lib/tools";
import { NextResponse, type NextRequest } from "next/server";
import { getToolById } from "~/lib/tools.server";
import { readMetrics, metricsUnavailable } from "~/app/api/v1/metrics";
import {
  validateApiKey,
  getApiKeyFromRequest,
  createApiErrorResponse,
  API_SECURITY_HEADERS,
} from "~/lib/api-auth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Validate API key
  const apiKey = getApiKeyFromRequest(request);
  const authResult = await validateApiKey(apiKey);

  if (!authResult.valid) {
    return createApiErrorResponse(authResult);
  }

  try {
    const { id } = await params;
    const tool = getToolById(id);

    if (!tool) {
      return NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Tool not found",
          },
        },
        { status: 404, headers: API_SECURITY_HEADERS }
      );
    }

    const metrics = await readMetrics(id);
    if (!metrics) return metricsUnavailable();

    // Format response
    const formattedTool = {
      id: tool.id,
      name: tool.name,
      description: tool.description,
      category: tool.category,
      type: tool.type,
      author: tool.author,
      authors: tool.authors,
      dateAdded: tool.dateAdded,
      repoUrl: tool.repoUrl,
      downloadUrl: tool.downloadUrl,
      websiteUrl: tool.websiteUrl,
      keywords: tool.keywords,
      screenshots: tool.screenshots,
      votes: metrics.votes.get(id) ?? 0,
      views: metrics.views.get(id) ?? 0,
      securityStatus: getApiSecurityStatus(tool),
      securityCheck: tool.securityCheck ? {
        passed: tool.securityCheck.passed,
        total: tool.securityCheck.total,
        filesScanned: tool.securityCheck.filesScanned,
        coverage: tool.securityCheck.coverage,
        lastChecked: tool.securityCheck.lastChecked,
        forceApproved: tool.securityCheck.forceApproved,
        aiSummary: tool.securityCheck.aiSummary,
        checks: tool.securityCheck.checks,
      } : null,
    };

    return NextResponse.json(
      { data: formattedTool },
      {
        headers: {
          ...API_SECURITY_HEADERS,
          "X-RateLimit-Remaining": String(authResult.remainingRequests ?? 0),
        },
      }
    );
  } catch {
    console.error("API error in tools/[id]");
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred",
        },
      },
      { status: 500, headers: API_SECURITY_HEADERS }
    );
  }
}
