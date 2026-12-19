"use client";

import { trackSponsorClick } from "~/lib/plausible";
import type { NewsletterSponsor } from "~/lib/newsletter.server";

export function NewsletterSponsors({
  sponsors,
}: {
  sponsors: NewsletterSponsor[];
}) {
  return (
    <section
      aria-labelledby="newsletter-sponsors"
      className="flex flex-wrap items-center justify-between gap-4 border-y border-[var(--border-subtle)] py-4"
    >
      <div className="space-y-1">
        <h2
          id="newsletter-sponsors"
          className="font-display text-xl font-semibold"
        >
          Sponsors
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Reach Intune admins every week.
        </p>
      </div>
      {sponsors.length ? (
        <ul className="flex flex-wrap gap-5">
          {sponsors.map((sponsor) => (
            <li key={sponsor.id}>
              <a
                href={sponsor.url}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="font-semibold text-[var(--accent-primary)] underline underline-offset-4"
                onClick={() => trackSponsorClick(sponsor.id, "newsletter")}
              >
                {sponsor.name}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <a
          className="btn btn-secondary"
          href="mailto:support@ugurlabs.com?subject=Awesome%20Intune%20Newsletter%20sponsorship"
        >
          Sponsor an issue
        </a>
      )}
    </section>
  );
}
