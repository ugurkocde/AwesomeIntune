# Awesome Intune Newsletter

Store entries in `editions.json` newest first. Keep `date` in YYYY-MM-DD
format and preserve the original issue fields. Each entry also includes
`brand` (`Intune Weekly` for archived issues or `Awesome Intune` for new issues),
`pdf` and `cover`. The two asset paths are relative to `public/newsletter/`.
New issues use `editions/<date>/awesome-intune-newsletter.pdf` for the PDF.
The engine includes `pdf_sha256` so a PDF-only edit changes the issue revision.
The issue and its assets are exposed at `/issues/<date>` and
`/editions/<date>/<file>` on `newsletter.awesomeintune.com`.

Add sponsor entries to `sponsors.json` with `id`, `name`, and `url`. Keep the
list empty to show the sponsorship contact link.

## Launch

1. Attach `newsletter.awesomeintune.com` to the existing Vercel project and
   configure its DNS record. Add the newsletter hostname to the Cloudflare
   Turnstile widget alongside the directory hostnames.
2. Apply the baseline, list consent, and newsletter send claims migrations
   before deploying the app and updated tool notification workflow. The
   baseline sorts before the existing delivery tracking migration, so include
   the older unapplied baseline when applying migration history.
3. Preview the launch announcement with
   `node scripts/announce-newsletter.mjs --dry-run`. The script selects
   confirmed tool subscribers present at cutover who have yet to subscribe
   to the newsletter. Run it with `--send` only after approval.
4. Preview an issue with `node scripts/send-newsletter.mjs --date YYYY-MM-DD`
   or the Send Awesome Intune Newsletter workflow. Use `--send` or the
   workflow's `send` input to wait for the intended issue revision and PDF
   to be live before sending.

The app uses its existing `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`RESEND_API_KEY`, `NEXT_PUBLIC_SITE_URL`,
`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, and `TURNSTILE_SECRET_KEY`. Signup requires
a verified Turnstile response when the site key is configured. The newsletter
hostname is built in. For local development, start Next with
`--hostname localhost` and open `newsletter.localhost` on the same port.
To configure a different hostname that resolves to the app, set
`NEWSLETTER_HOST` before `next build`. Next embeds the value in its rewrite
manifest, so changing the hostname requires a rebuild.

The scheduled tool alerts workflow passes `--send` explicitly. A local run of
`node scripts/notify-subscribers.mjs` only previews its plan.

The send workflow shares `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`RESEND_API_KEY`, and `SITE_URL` with the tool alerts workflow. Local dry runs
require only the Supabase credentials. Preview logs list subscriber IDs.

A pending send claim with an unknown outcome prevents automatic retries.
Verify the delivery in Resend before releasing a claim for a message that
was never accepted. Keep completed claims to preserve deduplication if a
recipient unsubscribes and later signs up again. Existing links without a
list target tool alerts. The unsubscribe page offers all lists as a separate
option.

## Local verification

`npm test` runs the browser tests with production integrations disabled.
To include subscription data tests, apply the migrations to an isolated local
database served through a Supabase-compatible `/rest/v1` endpoint on
`127.0.0.1:3102`. Set
`NEWSLETTER_TEST_DB_URL=http://127.0.0.1:3102` and
`NEWSLETTER_TEST_DB_KEY` to its service role JWT. Playwright starts a mock
Resend server on port 3103. Run script selection and email tests with
`node --test scripts/newsletter.test.mjs`.
