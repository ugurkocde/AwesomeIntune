import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env } from "~/env";
import { newsletterOrigin } from "~/lib/newsletter-host";
import { SUBSCRIPTION_LISTS } from "~/lib/subscription";
import { supabase } from "~/lib/supabase";

const confirmation = z.object({
  token: z.uuid(),
  list: z.enum(SUBSCRIPTION_LISTS).default("tools"),
});

function confirmPage(request: NextRequest, list: string | null) {
  const origin =
    list === "newsletter"
      ? newsletterOrigin(request)
      : env.NEXT_PUBLIC_SITE_URL;
  const url = new URL("/confirm", origin);
  url.searchParams.set("list", list === "newsletter" ? list : "tools");
  return url;
}

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const url = confirmPage(request, params.get("list"));
  url.searchParams.set("token", params.get("token") ?? "");
  return NextResponse.redirect(url);
}

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const input = confirmation.safeParse({
    token: form?.get("token"),
    list: form?.get("list") ?? undefined,
  });
  const url = confirmPage(request, input.success ? input.data.list : null);

  if (!input.success) {
    url.searchParams.set("status", "invalid");
  } else {
    const result = await supabase.rpc("confirm_subscription", {
      p_token: input.data.token,
      p_list: input.data.list,
    });
    if (result.error)
      console.error("Failed to confirm subscription:", result.error.code);
    url.searchParams.set(
      "status",
      result.error ? "error" : result.data === true ? "confirmed" : "invalid",
    );
  }

  return NextResponse.redirect(url, 303);
}
