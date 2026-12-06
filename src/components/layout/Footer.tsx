"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { COMMUNITY_URL, GITHUB_REPO_URL, SITE_CONFIG } from "~/lib/constants";
import { SubscribeForm } from "~/components/newsletter/SubscribeForm";
import { trackSponsorClick } from "~/lib/plausible";

export function Footer({
  newsletter = false,
  subscriptionPage = false,
}: {
  newsletter?: boolean;
  subscriptionPage?: boolean;
}) {
  const mainUrl = newsletter ? SITE_CONFIG.url : "";
  const currentYear = new Date().getFullYear();
  const pathname = usePathname();
  const showDirectoryExtras = !newsletter && pathname !== "/pick";

  return (
    <footer
      className="relative mt-auto border-t"
      style={{
        borderColor: "var(--border-subtle)",
        background: "var(--bg-secondary)",
      }}
    >
      <div className="container-main pt-12 pb-6 md:pt-16 md:pb-8">
        <div
          className={`grid gap-8 md:grid-cols-2 ${showDirectoryExtras ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
        >
          {/* Brand Column */}
          <div className="space-y-4">
            <Link
              href={`${mainUrl}/`}
              className="inline-flex items-center gap-3"
            >
              <Image
                src="/awesome-a-512.png"
                alt=""
                width={36}
                height={36}
                className="h-9 w-9 shrink-0"
              />
              <span
                className="font-display text-lg font-bold tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                AWESOME
                <span style={{ color: "var(--accent-primary)" }}> INTUNE</span>
              </span>
            </Link>
            <p
              className="max-w-xs text-sm"
              style={{ color: "var(--text-secondary)" }}
            >
              {SITE_CONFIG.description}
            </p>
            {showDirectoryExtras && !subscriptionPage && (
              <div className="pt-2">
                <p
                  className="mb-2 text-xs font-medium tracking-wide uppercase"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Stay Updated
                </p>
                <SubscribeForm variant="footer" />
              </div>
            )}
          </div>

          {/* Links Column */}
          <div className="space-y-4">
            <h3
              className="font-display text-sm font-semibold tracking-wide uppercase"
              style={{ color: "var(--text-tertiary)" }}
            >
              Links
            </h3>
            <nav className="flex flex-col gap-2">
              <Link
                href={`${mainUrl}/#tools`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Browse All Tools
              </Link>
              <Link
                href={`${mainUrl}/submit`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Submit a Tool
              </Link>
              <Link
                href={`${mainUrl}/ideas`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Tool Ideas
              </Link>
              <Link
                href={`${mainUrl}/pick`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Awesome Pick
              </Link>
              <Link
                href={`${mainUrl}/stats`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Directory Stats
              </Link>
              <Link
                href={`${mainUrl}/compare`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Compare Tools
              </Link>
              <Link
                href={`${mainUrl}/my-tools`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                My Tools
              </Link>
              <Link
                href={`${mainUrl}/authors`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Contributors
              </Link>
              <Link
                href={`${mainUrl}/developers`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Developer API
              </Link>
              <a
                href={`${GITHUB_REPO_URL}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Report an Issue
              </a>
              <Link
                href={`${mainUrl}/privacy`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Privacy Policy
              </Link>
              <Link
                href={`${mainUrl}/legal`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Legal Notice
              </Link>
              <Link
                href={`${mainUrl}/terms`}
                className="text-sm transition-colors hover:text-[var(--accent-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                Terms of Service
              </Link>
            </nav>
          </div>

          {/* Connect Column */}
          <div className="space-y-4">
            <h3
              className="font-display text-sm font-semibold tracking-wide uppercase"
              style={{ color: "var(--text-tertiary)" }}
            >
              Connect
            </h3>
            <nav
              aria-label="Connect with Awesome Intune"
              className="flex max-w-xs flex-col gap-2.5"
            >
              {[
                {
                  name: "LinkedIn",
                  href: COMMUNITY_URL,
                  color: "#0a66c2",
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                    </svg>
                  ),
                },
                {
                  name: "GitHub",
                  href: GITHUB_REPO_URL,
                  color: "#303b4a",
                  icon: (
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                    </svg>
                  ),
                },
              ]
                .filter((item) => item.href)
                .map((item) => (
                  <a
                    key={item.name}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex min-h-14 touch-manipulation items-center gap-3 rounded-xl border border-[color:var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[color:var(--border-accent)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                      style={{ backgroundColor: item.color }}
                    >
                      {item.icon}
                    </span>
                    <span className="flex-1">{item.name}</span>
                    <span
                      aria-hidden="true"
                      className="text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)]"
                    >
                      ↗
                    </span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ))}
            </nav>
          </div>

          {/* Sponsors Column */}
          {showDirectoryExtras && (
            <div className="space-y-4">
              <h3
                className="font-display text-sm font-semibold tracking-wide uppercase"
                style={{ color: "var(--text-tertiary)" }}
              >
                Sponsors
              </h3>
              <div className="grid grid-cols-[repeat(3,max-content)] items-center gap-4 sm:flex sm:flex-wrap sm:gap-6">
                <a
                  href="https://eido.io/?utm_source=awesome_intune"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sponsor-logo-link group inline-block rounded-sm transition-transform duration-300 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-4"
                  onClick={() => trackSponsorClick("eido", "footer")}
                >
                  <Image
                    src="/sponsors/eido-light.svg"
                    alt="eido sponsor"
                    width={86}
                    height={29}
                    className="sponsor-logo-dark h-auto w-[68px] opacity-70 transition-opacity duration-300 group-hover:opacity-100 sm:w-[86px]"
                  />
                  <Image
                    src="/sponsors/eido-dark.svg"
                    alt="eido sponsor"
                    width={86}
                    height={29}
                    className="sponsor-logo-light h-auto w-[68px] transition-opacity duration-300 group-hover:opacity-100 sm:w-[86px]"
                  />
                </a>
                <a
                  href="https://zerotouch.ai/?utm_source=awesome_intune"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sponsor-logo-link group inline-block rounded-sm transition-transform duration-300 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-4"
                  onClick={() => trackSponsorClick("zerotouch", "footer")}
                >
                  <Image
                    src="/sponsors/zerotouch-light.png"
                    alt="ZeroTouch sponsor"
                    width={125}
                    height={50}
                    className="sponsor-logo-dark h-[38px] w-auto opacity-70 transition-opacity duration-300 group-hover:opacity-100 sm:h-[50px]"
                  />
                  <Image
                    src="/sponsors/zerotouch-dark.png"
                    alt="ZeroTouch sponsor"
                    width={125}
                    height={50}
                    className="sponsor-logo-light h-[38px] w-auto transition-opacity duration-300 group-hover:opacity-100 sm:h-[50px]"
                  />
                </a>
                <a
                  href="https://devote.com/?utm_source=awesome_intune"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-block rounded-sm transition-transform duration-300 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-4"
                  onClick={() => trackSponsorClick("devote", "footer")}
                >
                  <Image
                    src="/sponsors/devote.png"
                    alt="Devote sponsor"
                    width={441}
                    height={520}
                    className="sponsor-logo-on-dark h-[38px] w-auto opacity-70 transition-[filter,opacity] duration-300 group-hover:opacity-100 sm:h-[50px]"
                  />
                </a>
                <a
                  href="https://devicie.com/?utm_source=awesome_intune"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-block rounded-sm transition-transform duration-300 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-4"
                  onClick={() => trackSponsorClick("devicie", "footer")}
                >
                  <Image
                    src="/sponsors/devicie.png"
                    alt="Devicie sponsor"
                    width={95}
                    height={34}
                    className="sponsor-logo-monochrome h-[27px] w-auto opacity-60 brightness-0 transition-opacity duration-300 group-hover:opacity-100 sm:h-[34px]"
                  />
                </a>
                <a
                  href="https://www.algiz-technology.com/?utm_source=awesome_intune"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-block rounded-sm transition-transform duration-300 hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-4 sm:-ml-1"
                  onClick={() => trackSponsorClick("algiz", "footer")}
                >
                  <Image
                    src="/sponsors/algiz.png"
                    alt="Algiz Technology sponsor"
                    width={520}
                    height={197}
                    className="sponsor-logo-on-dark h-[27px] w-auto opacity-70 transition-[filter,opacity] duration-300 group-hover:opacity-100 sm:h-[34px]"
                  />
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Bar */}
        <div
          className="mt-12 border-t pt-6"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {/* Site disclaimer */}
          <p
            className="mb-4 text-center text-[11px] tracking-wide"
            style={{ color: "var(--text-tertiary)" }}
          >
            All tools belong to their respective authors and communities
            <span className="mx-2" style={{ opacity: 0.4 }}>
              |
            </span>
            Always test in non-production environments first
          </p>

          <div>
            <p
              className="text-center text-sm md:text-left"
              style={{ color: "var(--text-tertiary)" }}
            >
              &copy; {currentYear}{" "}
              <a
                href="https://ugurlabs.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit Ugur Labs"
                className="inline-flex rounded-sm align-middle opacity-80 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-secondary)]"
              >
                <Image
                  src="/ugur-labs-logo.svg"
                  alt=""
                  width={74}
                  height={14}
                  className="ugur-labs-logo-light h-[14px] w-auto"
                />
                <Image
                  src="/ugur-labs-logo-dark.svg"
                  alt=""
                  width={74}
                  height={14}
                  className="ugur-labs-logo-dark h-[14px] w-auto"
                />
              </a>
              . Built for the community.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
