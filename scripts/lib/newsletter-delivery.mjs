import { createHash } from "node:crypto";
import {
  createEmailClients,
  getDeliveries,
  sendWithRetry,
} from "./subscriber-email.mjs";

export function recipientKey(deliveryId, email) {
  return createHash("sha256")
    .update(`awesomeintune:${deliveryId}:${email.trim().toLowerCase()}`)
    .digest("hex");
}

async function getClaims(supabase, deliveryId) {
  const pageSize = 1000;
  const claims = new Map();

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("newsletter_send_claims")
      .select("recipient_key, sent_at")
      .eq("delivery_id", deliveryId)
      .order("recipient_key")
      .range(from, from + pageSize - 1);

    if (error)
      throw new Error(`Failed to fetch newsletter claims: ${error.message}`);
    for (const row of data) claims.set(row.recipient_key, row.sent_at);
    if (data.length < pageSize) return claims;
  }
}

export function planNewsletterDeliveries(
  subscribers,
  deliveryId,
  deliveries,
  claims,
) {
  const pending = new Map();
  const unresolved = new Set();

  for (const subscriber of subscribers) {
    const key = recipientKey(deliveryId, subscriber.email);
    if (deliveries.get(subscriber.id)?.has(deliveryId)) continue;
    if (!claims.has(key)) {
      if (!pending.has(key)) pending.set(key, subscriber);
    } else if (claims.get(key) === null) {
      unresolved.add(key);
    }
  }

  return { pending, unresolved };
}

export async function runNewsletterDelivery({
  deliveryId,
  send,
  getRecipients,
  render,
  clients = createEmailClients(send),
}) {
  const { supabase, resend } = clients;
  const [recipients, deliveries, claims] = await Promise.all([
    getRecipients(supabase),
    getDeliveries(supabase, [deliveryId]),
    getClaims(supabase, deliveryId),
  ]);
  const { pending, unresolved } = planNewsletterDeliveries(
    recipients,
    deliveryId,
    deliveries,
    claims,
  );

  console.log(
    `${deliveryId}: ${recipients.length} eligible, ${pending.size} pending, ${unresolved.size} require verification.`,
  );
  if (!send) {
    for (const subscriber of pending.values())
      console.log(`Would send to subscriber ${subscriber.id}`);
    return;
  }

  let sent = 0;
  let failed = unresolved.size;
  for (const [key, subscriber] of pending) {
    const payload = render(subscriber);
    const args = {
      p_delivery_id: deliveryId,
      p_recipient_key: key,
      p_subscriber_id: subscriber.id,
    };
    const claim = await supabase.rpc("claim_newsletter_send", args);
    if (claim.error)
      throw new Error(
        `Could not claim newsletter delivery: ${claim.error.message}`,
      );
    if (claim.data !== true) continue;

    const { error, uncertain, skipped } = await sendWithRetry(
      resend,
      payload,
      { idempotencyKey: key },
      {
        canSend: async () =>
          (await getRecipients(supabase, subscriber.id)).length > 0,
      },
    );
    if (error || skipped) {
      if (error)
        console.error(
          `Delivery ${key.slice(0, 12)} failed: ${error.name ?? "unknown error"}`,
        );
      if (error || uncertain) failed++;
      if (!uncertain) {
        const released = await supabase
          .from("newsletter_send_claims")
          .delete()
          .eq("delivery_id", deliveryId)
          .eq("recipient_key", key)
          .is("sent_at", null);
        if (released.error)
          throw new Error(
            `Could not release newsletter claim: ${released.error.message}`,
          );
      } else {
        console.error(
          `Verify delivery ${key.slice(0, 12)} with Resend before clearing the pending claim.`,
        );
      }
      if (skipped) continue;
    } else {
      const result = await supabase.rpc("record_newsletter_send", args);
      if (result.error) {
        throw new Error(
          `Could not record send for delivery ${key.slice(0, 12)}. Verify with Resend: ${result.error.message}`,
        );
      }
      sent++;
    }
    await new Promise((resolve) => setTimeout(resolve, 550));
  }

  console.log(`Sent ${sent} email(s).`);
  if (failed)
    throw new Error(
      `${failed} delivery attempt(s) failed or need verification.`,
    );
}
