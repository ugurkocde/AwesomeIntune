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
2. Follow the [production database cutover](#production-database-cutover)
   before deploying the app and updated tool notification workflow.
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

## Production database cutover

1. Confirm the linked Supabase project is production and capture its current
   migration history with `supabase migration list --remote`. Production
   already has the schema changes from these migrations on `main`. Skip their
   SQL during the cutover.

   - `20260909200301_community_metrics.sql` is already recorded in the ledger.
   - `20260919093000_api_rate_limit.sql` created the rate-limit table and
     function. Its version is missing from the ledger.
   - `20260919120000_notification_deliveries.sql` created per-recipient delivery
     tracking. Its version is missing from the ledger.

2. Run only the following SQL files from `supabase/migrations/` using the
   production SQL editor, in this order. Run each file in its own transaction
   and confirm it committed before continuing. On a partial retry, resume from
   the first file whose changes did not commit.

   1. `20260919115900_subscriber_tables_baseline.sql`
   2. `20261206124623_subscriber_list_consent.sql`
   3. `20261206124624_newsletter_send_claims.sql`

3. Verify that the three files took effect and that the rate-limit and delivery
   tracking objects match their existing migrations. Record the five missing
   versions in the linked production ledger. The repair commands record the
   versions without executing their SQL. If resuming after a partial repair,
   run only the commands for versions still missing from the ledger.

   ```sh
   supabase migration repair 20260919093000 --status applied --remote
   supabase migration repair 20260919115900 --status applied --remote
   supabase migration repair 20260919120000 --status applied --remote
   supabase migration repair 20261206124623 --status applied --remote
   supabase migration repair 20261206124624 --status applied --remote
   ```

4. Run `supabase migration list --remote` again and check that all six versions
   above appear on both sides. If the ledger also contains older versions with
   no matching local files, recover and review the original migrations under
   their existing versions to reconcile the history. Before any generic
   `supabase db push`, run `supabase db push --remote --dry-run` and confirm that
   the histories match and the preview proposes only the expected new work.

## Local verification

`npm test` runs the browser tests with production integrations disabled.
To include subscription data tests, apply the migrations to an isolated local
database served through a Supabase-compatible `/rest/v1` endpoint on
`127.0.0.1:3102`. Set
`NEWSLETTER_TEST_DB_URL=http://127.0.0.1:3102` and
`NEWSLETTER_TEST_DB_KEY` to its service role JWT. Playwright starts a mock
Resend server on port 3103. Run script selection and email tests with
`node --test scripts/newsletter.test.mjs`.
