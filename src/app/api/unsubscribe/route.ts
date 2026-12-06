import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { supabase } from "~/lib/supabase";
import { env } from "~/env";
import { newsletterOrigin } from "~/lib/newsletter-host";
import { UNSUBSCRIBE_LISTS } from "~/lib/subscription";

const unsubscribeRequest = z.object({
  token: z.uuid(),
  list: z.enum(UNSUBSCRIBE_LISTS).default("tools"),
});

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const list = params.get("list") ?? "tools";
  const origin =
    list === "newsletter"
      ? newsletterOrigin(request)
      : env.NEXT_PUBLIC_SITE_URL;
  const url = new URL("/unsubscribe", origin);
  url.searchParams.set("token", params.get("token") ?? "");
  url.searchParams.set("list", list);
  return NextResponse.redirect(url);
}

export async function POST(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const input = unsubscribeRequest.safeParse(
    params.has("token")
      ? { token: params.get("token"), list: params.get("list") ?? undefined }
      : await request.json().catch(() => null),
  );

  if (!input.success) {
    return NextResponse.json(
      { error: "Invalid unsubscribe link." },
      { status: 400 },
    );
  }

  const { error } = await supabase.rpc("unsubscribe_from_list", {
    p_token: input.data.token,
    p_list: input.data.list,
  });
  if (error) {
    console.error("Failed to unsubscribe:", error.code);
    return NextResponse.json(
      { error: "Failed to unsubscribe. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}
