import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { runNewsletterDelivery } from "./lib/newsletter-delivery.mjs";
import { renderNewsletterEmail } from "./lib/newsletter-email.mjs";
import {
  getConfirmedSubscribers,
  NEWSLETTER_URL,
  SITE_URL,
  unsubscribeLinks,
} from "./lib/subscriber-email.mjs";

export function getAnnouncementRecipients(supabase, subscriberId) {
  return getConfirmedSubscribers(supabase, "tool_alerts", {
    launch: true,
    subscriberId,
  });
}

export function renderAnnouncement(subscriber) {
  const confirm = new URL("/confirm", NEWSLETTER_URL);
  confirm.search = new URLSearchParams({
    token: subscriber.newsletter_token,
    list: "newsletter",
  }).toString();

  return renderNewsletterEmail({
    subscriber,
    subject: "Intune Weekly is now the Awesome Intune Newsletter",
    paragraphs: [
      "You are receiving this one-time invitation because you subscribed to Awesome Intune tool alerts.",
      "The newsletter covers Microsoft Intune updates, upcoming changes, and deadlines. If you want to receive it, open your personal link and select Confirm subscription on the page.",
    ],
    links: [["Yes, send me the weekly newsletter", confirm.href]],
    unsubscribe: unsubscribeLinks(
      subscriber.unsubscribe_token,
      "tools",
      SITE_URL,
    ),
  });
}

async function main() {
  const { values } = parseArgs({
    options: { send: { type: "boolean" }, "dry-run": { type: "boolean" } },
  });
  if (values.send && values["dry-run"])
    throw new Error("Choose either --send or --dry-run");

  await runNewsletterDelivery({
    deliveryId: "campaign:newsletter-launch",
    send: values.send === true,
    getRecipients: getAnnouncementRecipients,
    render: renderAnnouncement,
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
