import { NextResponse } from "next/server";
import { z } from "zod";
import { supabase } from "~/lib/supabase";

export interface ApiKeyValidationResult {
  valid: boolean;
  errorCode?:
    | "INVALID_KEY"
    | "KEY_DISABLED"
    | "RATE_LIMIT_EXCEEDED"
    | "SERVICE_UNAVAILABLE";
  errorMessage?: string;
  remainingRequests?: number;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}

const keyUsage = z
  .array(
    z.object({
      is_valid: z.boolean(),
      error_code: z
        .enum(["INVALID_KEY", "KEY_DISABLED", "RATE_LIMIT_EXCEEDED"])
        .nullable(),
      remaining_requests: z.number().int().nonnegative().nullable(),
    }),
  )
  .length(1);

const unavailable = {
  valid: false,
  errorCode: "SERVICE_UNAVAILABLE",
  errorMessage: "API key validation is temporarily unavailable.",
} as const;

// Strict UUID v4 format validation for API keys
const API_KEY_REGEX =
  /^ai_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Hash an API key using SHA-256 for secure storage and lookup.
 */
export async function hashApiKey(key: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(key);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Validates an API key and increments usage counters atomically.
 * Uses the use_api_key_hash RPC function for atomic operations.
 */
export async function validateApiKey(
  key: string | null,
): Promise<ApiKeyValidationResult> {
  if (!key) {
    return {
      valid: false,
      errorCode: "INVALID_KEY",
      errorMessage: "Missing API key. Include X-API-Key header.",
    };
  }

  // Validate key format (must match ai_ + UUID pattern)
  if (!API_KEY_REGEX.test(key)) {
    return {
      valid: false,
      errorCode: "INVALID_KEY",
      errorMessage: "Invalid API key format.",
    };
  }

  try {
    const usage = await supabase.rpc("use_api_key_hash", {
      p_key_hash: await hashApiKey(key),
    });
    if (usage.error) return unavailable;
    const parsed = keyUsage.safeParse(usage.data);
    const result = parsed.data?.[0];
    if (!result) return unavailable;

    if (!result.is_valid) {
      const messages = {
        INVALID_KEY: "Invalid API key.",
        KEY_DISABLED: "This API key has been disabled.",
        RATE_LIMIT_EXCEEDED:
          "Rate limit exceeded. Limit resets at midnight UTC.",
      };
      const errorCode = result.error_code ?? "INVALID_KEY";
      return { valid: false, errorCode, errorMessage: messages[errorCode] };
    }

    if (result.remaining_requests === null) return unavailable;
    return { valid: true, remainingRequests: result.remaining_requests };
  } catch {
    return unavailable;
  }
}

/**
 * Security headers for API responses.
 */
export const API_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'",
} as const;

/**
 * Creates an error response for API authentication failures.
 */
export function createApiErrorResponse(
  result: ApiKeyValidationResult,
): NextResponse<ApiErrorResponse> {
  const statusCodes: Record<string, number> = {
    INVALID_KEY: 401,
    KEY_DISABLED: 403,
    RATE_LIMIT_EXCEEDED: 429,
    SERVICE_UNAVAILABLE: 503,
  };

  return NextResponse.json(
    {
      error: {
        code: result.errorCode ?? "INVALID_KEY",
        message: result.errorMessage ?? "Authentication failed.",
      },
    },
    {
      status: statusCodes[result.errorCode ?? "INVALID_KEY"] ?? 401,
      headers: API_SECURITY_HEADERS,
    },
  );
}

/**
 * Extracts API key from request headers.
 */
export function getApiKeyFromRequest(request: Request): string | null {
  const header = request.headers.get("X-API-Key");
  if (header !== null) return header;
  // The legacy plugin manifest supports only standard HTTP authentication.
  return (
    /^Bearer +([^ ]+)$/i.exec(
      request.headers.get("Authorization") ?? "",
    )?.[1] ?? null
  );
}

/**
 * Generates a new API key with the ai_ prefix.
 */
export function generateApiKey(): string {
  return `ai_${crypto.randomUUID()}`;
}

/**
 * Gets the prefix of an API key for display (first 12 chars).
 */
export function getApiKeyPrefix(key: string): string {
  return key.slice(0, 12) + "...";
}
