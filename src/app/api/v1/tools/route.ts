import { getApiSecurityStatus } from "~/lib/tools";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getAllTools } from "~/lib/tools.server";
import { readMetrics, metricsUnavailable } from "~/app/api/v1/metrics";
import {
  validateApiKey,
  getApiKeyFromRequest,
  createApiErrorResponse,
  API_SECURITY_HEADERS,
} from "~/lib/api-auth";

// Cache for tools data
let cachedTools: ReturnType<typeof getAllTools> | null = null;
let cacheTimestamp = 0;
const CACHE_DURATION_MS = 60 * 1000; // 60 seconds

// Valid categories and types for validation
const VALID_CATEGORIES = [
  "reporting",
  "automation",
  "packaging",
  "troubleshooting",
  "security",
  "configuration",
  "monitoring",
  "migration",
  "other",
] as const;

const VALID_TYPES = [
  "powershell-module",
  "powershell-script",
  "web-app",
  "desktop-app",
  "browser-extension",
  "cli-tool",
  "api-wrapper",
  "documentation",
  "other",
] as const;

// Query parameter schema with enum validation
const querySchema = z.object({
  category: z.enum(VALID_CATEGORIES).optional(),
  type: z.enum(VALID_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(["newest", "popular", "votes", "name"]).default("newest"),
});

export async function GET(request: NextRequest) {
  // Validate API key
  const apiKey = getApiKeyFromRequest(request);
  const authResult = await validateApiKey(apiKey);

  if (!authResult.valid) {
    return createApiErrorResponse(authResult);
  }

  try {
    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const params = {
      category: searchParams.get("category") ?? undefined,
      type: searchParams.get("type") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      offset: searchParams.get("offset") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
    };

    const queryResult = querySchema.safeParse(params);
    if (!queryResult.success) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PARAMS",
            message: "Invalid query parameters",
          },
        },
        { status: 400, headers: API_SECURITY_HEADERS }
      );
    }

    const { category, type, limit, offset, sort } = queryResult.data;

    // Get tools (with caching)
    const now = Date.now();
    if (!cachedTools || now - cacheTimestamp > CACHE_DURATION_MS) {
      cachedTools = getAllTools();
      cacheTimestamp = now;
    }

    let tools = [...cachedTools];

    // Apply filters
    if (category) {
      tools = tools.filter((t) => t.category === category);
    }
    if (type) {
      tools = tools.filter((t) => t.type === type);
    }

    const metrics = await readMetrics();
    if (!metrics) return metricsUnavailable();
    const { votes: voteCounts, views: viewCounts } = metrics;

    // Apply sorting
    switch (sort) {
      case "newest":
        tools.sort(
          (a, b) =>
            new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
        );
        break;
      case "votes":
        tools.sort(
          (a, b) => (voteCounts.get(b.id) ?? 0) - (voteCounts.get(a.id) ?? 0)
        );
        break;
      case "popular":
        // Combine views and votes for popularity
        tools.sort((a, b) => {
          const scoreA = (viewCounts.get(a.id) ?? 0) + (voteCounts.get(a.id) ?? 0) * 10;
          const scoreB = (viewCounts.get(b.id) ?? 0) + (voteCounts.get(b.id) ?? 0) * 10;
          return scoreB - scoreA;
        });
        break;
      case "name":
        tools.sort((a, b) => a.name.localeCompare(b.name));
        break;
    }

    const total = tools.length;

    // Apply pagination
    tools = tools.slice(offset, offset + limit);

    // Format response (exclude internal fields, add stats)
    const formattedTools = tools.map((tool) => ({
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
      votes: voteCounts.get(tool.id) ?? 0,
      views: viewCounts.get(tool.id) ?? 0,
      securityStatus: getApiSecurityStatus(tool),
      securityCheck: tool.securityCheck ? {
        passed: tool.securityCheck.passed,
        total: tool.securityCheck.total,
        filesScanned: tool.securityCheck.filesScanned,
        coverage: tool.securityCheck.coverage,
        lastChecked: tool.securityCheck.lastChecked,
      } : null,
    }));

    return NextResponse.json(
      {
        data: formattedTools,
        meta: {
          total,
          limit,
          offset,
          hasMore: offset + limit < total,
        },
      },
      {
        headers: {
          ...API_SECURITY_HEADERS,
          "X-RateLimit-Remaining": String(authResult.remainingRequests ?? 0),
        },
      }
    );
  } catch {
    console.error("API error in tools list");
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
