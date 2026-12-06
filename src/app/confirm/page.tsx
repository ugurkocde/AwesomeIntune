import type { Metadata } from "next";
import { z } from "zod";
import { SUBSCRIPTION_LABELS } from "~/lib/subscription";
import { NEWSLETTER_ORIGIN } from "~/lib/newsletter";

export const metadata: Metadata = {
  title: "Confirm your subscription | Awesome Intune",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; list?: string; status?: string }>;
}) {
  const { token, list, status } = await searchParams;
  const selected = list === "newsletter" ? "newsletter" : "tools";
  const label = SUBSCRIPTION_LABELS[selected];
  const confirmed = status === "confirmed";
  const valid = z.uuid().safeParse(token).success;

  return (
    <section className="container-main flex min-h-[65vh] items-center justify-center pt-32 pb-16">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-8 text-center">
        <h1 className="font-display mb-3 text-3xl font-semibold">
          {confirmed ? "Subscription confirmed" : "Confirm your subscription"}
        </h1>
        <p className="mb-6 text-[var(--text-secondary)]">
          {confirmed
            ? `You are subscribed to ${label}.`
            : status === "error"
              ? "We could not confirm your subscription. Open the link in your email to try again."
              : valid
                ? `Select the button below to receive ${label}.`
                : "This confirmation link is invalid or has expired. Sign up again for a new link."}
        </p>
        {!confirmed && valid && (
          <form action="/api/confirm" method="post">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="list" value={selected} />
            <button type="submit" className="btn btn-primary">
              Confirm subscription
            </button>
          </form>
        )}
        {(confirmed || !valid) && (
          <a
            href={selected === "newsletter" ? NEWSLETTER_ORIGIN : "/"}
            className="btn btn-secondary"
          >
            {selected === "newsletter"
              ? "Visit the newsletter"
              : "Browse tools"}
          </a>
        )}
      </div>
    </section>
  );
}
