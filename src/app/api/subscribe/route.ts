import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { supabase } from "~/lib/supabase";
import { resend, EMAIL_FROM } from "~/lib/resend";
import { ConfirmSubscription } from "~/emails/ConfirmSubscription";
import { enforceDurableRateLimit } from "~/lib/rate-limit.server";
import { verifyTurnstileToken } from "~/lib/turnstile";
import { SUBSCRIPTION_LISTS } from "~/lib/subscription";
import { NEWSLETTER_NAME } from "~/lib/newsletter";
import { newsletterOrigin } from "~/lib/newsletter-host";
import { env } from "~/env";

const subscribeSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  list: z.enum(SUBSCRIPTION_LISTS).default("tools"),
  turnstileToken: z.string().max(2048).optional(),
});

const SUCCESS = {
  success: true,
  message: "Please check your email to confirm.",
};

export async function POST(request: NextRequest) {
  const limited = await enforceDurableRateLimit(
    request,
    "subscribe",
    5,
    60_000,
  );
  if (limited) return limited;

  try {
    const result = subscribeSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message ?? "Invalid signup" },
        { status: 400 },
      );
    }

    const { email, list, turnstileToken } = result.data;
    if (
      env.NEXT_PUBLIC_TURNSTILE_SITE_KEY &&
      (!turnstileToken || !(await verifyTurnstileToken(turnstileToken)))
    ) {
      return NextResponse.json(
        { error: "Verification failed. Please try again." },
        { status: 400 },
      );
    }

    const signup = await supabase.rpc("request_subscription", {
      p_email: email,
      p_list: list,
    });
    if (!signup.error && signup.data === null) {
      return NextResponse.json(SUCCESS);
    }
    const parsedToken = z.uuid().safeParse(signup.data);
    if (signup.error || !parsedToken.success) {
      console.error(
        "Failed to prepare subscriber confirmation:",
        signup.error?.code,
      );
      return NextResponse.json(
        { error: "Failed to sign up. Please try again." },
        { status: 500 },
      );
    }

    const origin =
      list === "newsletter"
        ? newsletterOrigin(request)
        : env.NEXT_PUBLIC_SITE_URL;
    const url = new URL("/confirm", origin);
    url.searchParams.set("token", parsedToken.data);
    url.searchParams.set("list", list);

    const { error: emailError } = await resend.emails.send({
      from: EMAIL_FROM,
      to: email,
      subject:
        list === "newsletter"
          ? `Confirm your subscription to the ${NEWSLETTER_NAME}`
          : "Confirm your email for Awesome Intune tool alerts",
      react: ConfirmSubscription({ confirmUrl: url.href, list }),
    });
    if (emailError)
      console.error("Failed to send confirmation email:", emailError.name);
  } catch (error) {
    console.error(
      "Subscription request failed:",
      error instanceof Error ? error.name : "Unknown error",
    );
    return NextResponse.json(
      { error: "Failed to sign up. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json(SUCCESS);
}
