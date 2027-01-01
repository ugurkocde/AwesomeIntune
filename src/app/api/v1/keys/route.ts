import { NextResponse, type NextRequest } from "next/server";
import { apiKeyRegistrationSchema } from "~/lib/schemas/api-key";
import { verifyTurnstileToken } from "~/lib/turnstile";
import {
  generateApiKey,
  hashApiKey,
  getApiKeyPrefix,
  API_SECURITY_HEADERS,
} from "~/lib/api-auth";
import { supabase } from "~/lib/supabase";
import { resend, EMAIL_FROM } from "~/lib/resend";
import { ApiKeyEmail } from "~/emails/ApiKeyEmail";

// Consistent response message to prevent email enumeration
const SUCCESS_MESSAGE =
  "If this address is eligible, check your inbox for your API key. If no email arrives, retry or contact support.";

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json().catch(() => null);

    // Validate the request data
    const result = apiKeyRegistrationSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: result.error.issues[0]?.message ?? "Invalid request",
          },
        },
        { status: 400, headers: API_SECURITY_HEADERS },
      );
    }

    const { name, email, turnstileToken } = result.data;

    // Sanitize name - allow only alphanumeric, spaces, and common punctuation
    const sanitizedName = name.replace(/[^\w\s\-'.]/g, "").trim();
    if (sanitizedName.length < 2) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Name contains invalid characters",
          },
        },
        { status: 400, headers: API_SECURITY_HEADERS },
      );
    }

    // Verify Turnstile CAPTCHA
    const isValidToken = await verifyTurnstileToken(turnstileToken);

    if (!isValidToken) {
      return NextResponse.json(
        {
          error: {
            code: "CAPTCHA_FAILED",
            message: "CAPTCHA verification failed. Please try again.",
          },
        },
        { status: 400, headers: API_SECURITY_HEADERS },
      );
    }

    const apiKey = generateApiKey();
    const keyHash = await hashApiKey(apiKey);
    // Reserve atomically so concurrent signups never send different keys.
    // The database stores only the digest and a short display prefix.
    const reservation = await supabase.rpc("reserve_api_key", {
      p_email: email,
      p_name: sanitizedName,
      p_key_hash: keyHash,
      p_key_prefix: getApiKeyPrefix(apiKey),
    });
    if (reservation.error || typeof reservation.data !== "boolean") {
      return NextResponse.json(
        {
          error: {
            code: "SERVICE_UNAVAILABLE",
            message:
              "Registration is temporarily unavailable. Please try again.",
          },
        },
        { status: 503, headers: API_SECURITY_HEADERS },
      );
    }

    if (reservation.data) {
      try {
        const delivery = await resend.emails.send({
          from: EMAIL_FROM,
          to: email,
          subject: "Your Awesome Intune API Key",
          react: ApiKeyEmail({ name: sanitizedName, apiKey }),
        });
        if (delivery.error || !delivery.data?.id)
          throw new Error("Email failed");
      } catch {
        // A rejected or ambiguous send must not strand the only copy of a
        // key. Revoke this issuance alone. Never touch another user's key or
        // reveal whether an address already had a registration.
        const cleanup = await supabase
          .from("api_keys")
          .delete()
          .eq("key_hash", keyHash);
        console.error(
          cleanup.error ? "API key cleanup failed" : "API key email failed",
        );
      }
    }

    return NextResponse.json(
      { success: true, message: SUCCESS_MESSAGE },
      { headers: API_SECURITY_HEADERS },
    );
  } catch {
    console.error("API key registration error");
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred. Please try again.",
        },
      },
      { status: 500, headers: API_SECURITY_HEADERS },
    );
  }
}
