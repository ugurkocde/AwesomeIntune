import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export const SITE_URL = process.env.SITE_URL || "https://www.awesomeintune.com";
export const NEWSLETTER_URL = "https://newsletter.awesomeintune.com";
export const EMAIL_FROM = "Awesome Intune <notifications@awesomeintune.com>";

export function createEmailClients(send = true) {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY } =
    process.env;
  if (
    !SUPABASE_URL ||
    !SUPABASE_SERVICE_ROLE_KEY ||
    (send && !RESEND_API_KEY)
  ) {
    throw new Error(
      "Missing required Supabase or Resend environment variables",
    );
  }

  return {
    supabase: createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY),
    resend: send ? new Resend(RESEND_API_KEY) : null,
  };
}

export function unsubscribeLinks(subscriber, list, origin) {
  const token =
    list === "newsletter"
      ? subscriber.newsletter_unsubscribe_token
      : subscriber.unsubscribe_token;
  const query = new URLSearchParams({ token, list });
  return {
    unsubscribeUrl: new URL(`/unsubscribe?${query}`, origin).href,
    headers: {
      "List-Unsubscribe": `<${new URL(`/api/unsubscribe?${query}`, origin).href}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

export async function getConfirmedSubscribers(
  supabase,
  list,
  { launch = false, subscriberId } = {},
) {
  const pageSize = 1000;
  const subscribers = [];

  for (let from = 0; ; from += pageSize) {
    const query = supabase
      .from("subscribers")
      .select(
        "id, email, unsubscribe_token, newsletter_token, newsletter_unsubscribe_token" +
          (list === "tool_alerts" && !launch
            ? ", tool_alerts_opted_in_at, tool_alerts_rejected_at"
            : ""),
      )
      .eq("confirmed", true)
      .eq(list, true)
      .order("id");

    if (launch)
      query.eq("newsletter", false).eq("newsletter_launch_eligible", true);
    if (subscriberId !== undefined) query.eq("id", subscriberId);
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw new Error(`Failed to fetch subscribers: ${error.message}`);

    subscribers.push(...data);
    if (data.length < pageSize) return subscribers;
  }
}

// Map of subscriber_id -> Set of tool_ids already delivered to them. Filtered
// by tool only, and paginated past the Supabase 1000-row API limit, so no
// delivery is missed (which would cause a duplicate send).
export async function getDeliveries(supabase, toolIds) {
  const pageSize = 1000;
  const delivered = new Map();

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("notification_deliveries")
      .select("tool_id, subscriber_id")
      .in("tool_id", toolIds)
      .order("tool_id", { ascending: true })
      .order("subscriber_id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`Failed to fetch deliveries: ${error.message}`);
    }

    for (const row of data ?? []) {
      const set = delivered.get(row.subscriber_id) ?? new Set();
      set.add(row.tool_id);
      delivered.set(row.subscriber_id, set);
    }

    if (!data || data.length < pageSize) break;
  }

  return delivered;
}

export async function recordDeliveries(supabase, rows) {
  if (!rows.length) return;
  // Ignore duplicates so an overlapping run cannot fail on the composite key.
  const { error } = await supabase
    .from("notification_deliveries")
    .upsert(rows, {
      onConflict: "tool_id,subscriber_id",
      ignoreDuplicates: true,
    });
  if (error) {
    throw new Error(`Failed to record deliveries: ${error.message}`);
  }
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Resend dedupes requests that share an Idempotency-Key, so a retry after a
// partial failure does not email a subscriber who already received this exact
// batch. The key hashes the rendered payload because Resend rejects a reused
// key whose payload changed, for example after a tool edit. Recipient delivery
// is tracked durably in notification_deliveries, so the 24-hour key window is
// only a secondary guard against a lost response.
export function notificationKey(subscriber, payload) {
  return createHash("sha256")
    .update(
      `awesomeintune:${subscriber.unsubscribe_token}:${JSON.stringify(payload)}`,
    )
    .digest("hex");
}

// Resend error names that are worth another attempt. Everything else, such as
// validation or authentication errors, fails permanently for this batch.
const RETRYABLE_ERROR_NAMES = new Set([
  "rate_limit_exceeded",
  "concurrent_idempotent_requests",
  "resource_locked",
  "internal_server_error",
  "application_error",
]);

function isRetryable(error) {
  if (!error) return false;
  // Thrown network errors carry no statusCode; retry those.
  if (typeof error.statusCode !== "number") return true;
  // 429 rate limits and 5xx server errors are transient. 409 is not retried
  // broadly because some 409s are permanent; the named set lists the
  // transient 409s explicitly.
  if (error.statusCode === 429 || error.statusCode >= 500) return true;
  return RETRYABLE_ERROR_NAMES.has(error.name);
}

// Retry transient failures within the run. Resend reports API failures in the
// resolved { error } result rather than by throwing, so both paths are retried.
export async function sendWithRetry(
  resend,
  payload,
  options,
  { attempts = 3, canSend } = {},
) {
  let lastError;
  let uncertain = false;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (canSend) {
      try {
        if (!(await canSend()))
          return { error: null, uncertain, skipped: true };
      } catch (error) {
        return { error, uncertain };
      }
    }

    try {
      const { error } = await resend.emails.send(payload, options);
      if (!error) return { error: null, uncertain: false };
      uncertain ||=
        typeof error.statusCode !== "number" ||
        error.statusCode >= 500 ||
        error.name === "concurrent_idempotent_requests" ||
        error.name === "invalid_idempotent_request";
      if (!isRetryable(error)) return { error, uncertain };
      lastError = error;
    } catch (error) {
      uncertain = true;
      lastError = error;
    }

    if (attempt < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }

  return { error: lastError, uncertain };
}
