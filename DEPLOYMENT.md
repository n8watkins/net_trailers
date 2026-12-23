# Deploying NetTrailers

NetTrailers runs on Cloudflare Workers as the `net-trailers` Worker in the owner's Cloudflare account, built by the OpenNext adapter (`@opennextjs/cloudflare`).
It is served at https://net-trailers.n8builds.dev, a Workers custom domain (`routes` in `wrangler.jsonc`; Cloudflare manages its DNS record and certificate).
The old address, https://nettrailers.n8builds.dev, stays a custom domain of the same Worker only so it can answer a permanent 301 to the new one, keeping the path and query (`worker/canonical.ts`).
The workers.dev address is off (`workers_dev: false` in `wrangler.jsonc`), so sign-in cookies and magic links all live on one address.
The old Vercel address, https://net-trailers.vercel.app, now redirects to the new one too (see "Moving off Vercel" below and `docs/HANDOFF.md`).

## How it fits together

- `npm run build:worker` runs `next build` (Turbopack) and turns its output into `.open-next/`: the server bundle (`.open-next/worker.js`) and the static assets.
- `worker/index.ts` is the Worker's entry point (`main` in `wrangler.jsonc`).
  It serves uploaded images, runs the Cron Triggers, and passes everything else to Next.
- **Database:** Turso through `@libsql/client` (`db/index.ts`), unchanged.
- **Uploads:** images go to the R2 bucket `net-trailers-uploads` (binding `UPLOADS`), replacing Vercel Blob.
  `/api/upload` stores them under `uploads/<userId>/<uuid>.<ext>` and returns the site-relative path `/uploads/...`, which `worker/uploads.ts` serves (immutable, `nosniff`, sandboxed).
  Only JPEG, PNG, WebP, GIF and AVIF are accepted, because uploads are served from the site's own origin (`lib/uploads.ts`).
  The Vercel Blob store was empty on 2026-11-03, so nothing had to be copied.
- **Images:** `next/image` resizes through the Cloudflare Images binding (`IMAGES`); uploads reach the optimizer through the same handler.
- **Caching:** the API routes' `export const revalidate` and the revalidated TMDB fetches live in the R2 bucket `net-trailers-opennext-cache`, with a regional Cache API layer and a Durable Object queue (`DOQueueHandler`) for background revalidation (`open-next.config.ts`).
  Nothing calls `revalidateTag` or `revalidatePath`, so there is no tag cache.
- **Edge cache:** Workers Cache sits in front of the `CachedPages` entrypoint (`exports` in `wrangler.jsonc`), and the default entrypoint sends it only what is the same for everyone who may get it: the TMDB catalogue routes, optimized images, and the public pages for signed-out visitors (`worker/edgeCache.ts`).
  Those pages name their build's `/_next/static` files, which only that build's static assets have (other versions answer them from R2, best effort: "Build files in R2" below), so a cached page must never be served by a build other than the one that rendered it.
  Cloudflare keys this cache by Worker version, but that did not prevent it on 2026-11-25: right after a deploy, a call from the new version's default entrypoint ran on the previous version's `CachedPages` (Workers Logs show both versions in one request), and that old home page was stored where the new version read it, so signed-out visitors got a page without its CSS and JS for about ten minutes.
  Now the default entrypoint puts its version (`CF_VERSION_METADATA.id`) in the cache key and in the request, `CachedPages` renders only for its own version and stamps the answer with the `X-NetTrailers-Build` header, and the default entrypoint serves a cached answer only when that stamp is its own version.
  Anything else is rendered directly, uncached, and logged as `edge_cache_build_mismatch`.
  Never turn on `cache.cross_version_cache`.
- **Calls to its own API:** the home page and shared-collection pages fetch the app's own API routes.
  `lib/selfFetch.ts` sends them through the service binding `WORKER_SELF_REFERENCE` instead of the public internet.
- **URLs:** links and those calls use the request's own origin (`lib/requestOrigin.ts`), so nothing reads `VERCEL_URL` or `VERCEL_ENV` any more, and the CSRF check always allows same-origin requests.
  `APP_ENV=production` (a `wrangler.jsonc` var) marks the Worker.
- **Analytics:** Cloudflare Web Analytics (`components/utility/WebAnalytics.tsx`) replaces Vercel Analytics once `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` is set at build time; Google Analytics goes to the n8builds.dev GA4 property (`G-JZQGKY9Q37`, set in `.github/workflows/deploy.yml`) behind the n8builds.dev consent rules (`lib/consent.ts`).
- **Changelog:** the `/changelog` page imports `CHANGELOG.md` at build time (a raw module, `next.config.js`), because the Worker has no filesystem.
  release-kit writes that file on each release (RELEASING.md), and the release commit's push to `main` deploys it.

## Cron Triggers

The two crons are Cron Triggers with the same times as the Vercel ones had (`worker/crons.ts`), each calling its `/api/cron/*` route in-process with `Authorization: Bearer $CRON_SECRET`:

| Route                                | Vercel      | Worker        |
| ------------------------------------ | ----------- | ------------- |
| `/api/cron/update-trending`          | `0 2 * * 1` | `0 2 * * MON` |
| `/api/cron/refresh-collection-cache` | `0 2 * * 0` | `0 2 * * SUN` |

Weekdays are named because Cloudflare counts them from 1 = Sunday, so Vercel's numbers would run a day early or be refused.
They run while the `CRONS_ENABLED` var is `"true"`, and do nothing otherwise; never run them on two platforms against the same database, or people get the same notifications twice.
Set it to `"true"` in `wrangler.jsonc` in the same change that turns off the Vercel project.

## Configuration

Plain values live in `wrangler.jsonc` (`vars`): `APP_ENV`, `CRONS_ENABLED`, `PUBLIC_URL`, `ADMIN_EMAILS` (the admin accounts' sign-in emails, comma-separated) and `EMAIL_FROM`.
Secrets are set with `npx wrangler secret put <NAME>` (it reads the value from stdin) and listed with `npx wrangler secret list`:

| Secret                                   | Used for                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | the database (`turso db show net-trailers --url`, `turso db tokens create net-trailers`) |
| `AUTH_SECRET`                            | Auth.js                                                                                  |
| `TMDB_API_KEY`                           | every movie and TV page                                                                  |
| `GEMINI_API_KEY`                         | smart search and the other AI features                                                   |
| `CRON_SECRET`                            | the Cron Triggers                                                                        |
| `TURNSTILE_SECRET_KEY`                   | the Turnstile check on the email sign-in form (`lib/turnstile.ts`)                       |
| `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`   | GitHub sign-in (optional; set on the live site, "Sign-in and admin" below)               |

Build-time values (inlined into the pages, all public) are set in the deploy workflow: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GA_MEASUREMENT_ID`, and `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` from a repository variable.
For a deploy by hand, export the same values in the shell first.
Never put a `.env` file in the project when building: OpenNext would bundle it into the Worker.

After changing bindings in `wrangler.jsonc`, run `npm run cf-typegen` (CI checks it).

## Email

The only email the site sends is the sign-in link, and only when someone asks for one.
It goes through Cloudflare Email Service: the `send_email` binding `EMAIL` in `wrangler.jsonc`, from `net-trailers@n8builds.dev` (the `EMAIL_FROM` var), with the display name "NetTrailers".
`n8builds.dev` is onboarded for sending (`npx wrangler email sending list`), so there is no API key, and the binding may send from that one address only (`allowed_sender_addresses`).
Any address on an onboarded domain can send without further setup, so changing the sender is a `wrangler.jsonc` change alone.
Replies to the sender address are not routed anywhere unless an Email Routing rule is added for it.
Before anything is sent, the email gate (`lib/email/gate.ts`) spends one unit from the site-wide caps (200 a day, 2,000 a month) and any per-caller limits (sign-in links: 5 a day per address, 20 per IP), kept in Turso.
Cloudflare includes 3,000 emails a month across the whole account, then charges $0.35 per 1,000; the site cap keeps this app inside that on its own.
Off Workers (`next dev`, `next start`, tests) there is no binding, so nothing is sent; the end-to-end tests write sign-in links to disk instead.

## Content Security Policy

Every page gets a fresh script nonce and its Content-Security-Policy from the proxy (`proxy.ts`, `lib/csp.ts`).
Scripts run only with that nonce, plus what those scripts load themselves (`'strict-dynamic'`: YouTube's player, Google Analytics, Turnstile, lazily loaded chunks), so production allows neither `'unsafe-inline'` nor `'unsafe-eval'` for scripts.
Next puts the nonce on its own scripts; the root layout reads it (which renders every page per request) and passes it to the analytics scripts.
Styles keep `'unsafe-inline'` for React style attributes.
A new third-party script must be loaded by a nonced script or get the nonce; a new host the browser talks to goes in `connect-src` or `frame-src`.

## Turnstile on sign-in

The email sign-in form runs Cloudflare Turnstile in the background as it opens (managed mode, "interaction-only" appearance: most people see nothing, and a small challenge appears only when Cloudflare is unsure).
Its token goes with the request for a link, and the Auth.js route checks it with siteverify before anything else (`lib/turnstile.ts`), so a request without a valid token never spends the sign-in email limits or sends an email.
The widget is "NetTrailers sign-in" in the Cloudflare dashboard (Turnstile), for `net-trailers.n8builds.dev`, `nettrailers.n8builds.dev` (the old address, until nothing links to it) and `localhost` (the workers.dev hostname is no longer served and can be removed from the widget).
A new host must be added to the widget's hostnames before the site is served from it, or the challenge fails there and nobody can sign in.
**Open owner reminder:** once nothing links to the old address any more, remove `nettrailers.n8builds.dev` and the workers.dev hostname from the NetTrailers sign-in Turnstile widget; keep localhost.
Its site key is public and set in the deploy workflow; its secret is the Worker secret `TURNSTILE_SECRET_KEY`.
The production Worker refuses every request for a link while that secret is missing.
Local runs and the end-to-end tests use Cloudflare's always-pass test keys.

## Automatic deploys

`.github/workflows/deploy.yml` builds and deploys on every push to `main`, and on demand from the Actions tab.
It needs a `CLOUDFLARE_API_TOKEN` repository secret: a Cloudflare API token made from the "Edit Cloudflare Workers" template, limited to the owner's account.
Until that secret exists, the workflow builds and then skips the deploy with a notice.

## Build files in R2

Each Worker version serves only the static files uploaded with it, and a deploy takes a while to reach every location ([version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)).
Until it has, a page rendered by one version can ask another version for its `/_next/static` files, in both directions: the previous build's page reaching a location already on the new version, and the new build's page reaching a location still on the previous one.
A page left open in a tab asks for its lazy chunks long after a deploy, days later if need be.
On 2026-12-01 this failed five of fourteen deploy checks: pages from the previous build kept coming for more than a minute after the deploy, their files answered 404 (and in four of the five, some of the new build's own files did too), so those visitors got pages without JavaScript or CSS.

So every build's `/_next/static` files are also kept in R2, where any version can read them:

- Before the deploy, the workflow copies the build's files to the `net-trailers-opennext-cache` bucket (the `NEXT_INC_CACHE_R2_BUCKET` binding) under `next-static/<path after /_next/static/>`, with each file's content type (`scripts/upload-static-files.ts`, using `wrangler r2 object put --remote`).
  They are in R2 before any location serves the new HTML.
- With the default asset-first routing (no `run_worker_first` or `not_found_handling` in `wrangler.jsonc`), a file the selected version's static assets do not have reaches the Worker: "a missing asset goes to the selected version's `fetch()` handler".
  `worker/staticFallback.ts` answers a GET or HEAD for such a path from R2, early in `worker/index.ts`, with the stored content type, `Cache-Control: public, max-age=31536000, immutable` (what `public/_headers` gives these files), the `ETag`, `X-Content-Type-Options: nosniff` and `X-NetTrailers-Static: r2`.
  A file R2 does not have gets the same plain 404 as before (`cheapAnswer` in `worker/edgeCache.ts`), and an R2 error is logged as `static_fallback_error` and also falls through to that 404.
- Next names these files by their content (or puts them under a folder named by the build id), so one key never holds two different files.
- The fallback reads only keys under `next-static/`, built from paths of plain file-name characters (letters, digits, `_`, `~`, `.`, `-`, and `/` between segments, never a `.` or `..` segment, never an encoded character).
  OpenNext's own entries in that bucket (`incremental-cache/...`, which can hold rendered pages) are out of reach, OpenNext never lists or prunes the bucket, and the cleanup below lists only `incremental-cache/`, so the two prefixes do not touch.
- Only the build's `/_next/static` files are uploaded: never HTML, never anything from `public/`.

The workflow keeps a list of the files already uploaded in the Actions cache (keys `next-static-uploaded-<run>`), so each deploy uploads only the files that are new to it, plus any it last uploaded more than 7 days ago (`REFRESH_DAYS` in `scripts/static-upload.ts`).
Without the list (the first run, or GitHub evicted it after 7 days without a deploy) it uploads everything again, which is safe.
Each upload is tried three times, eight at a time; the list gains only the files that went up.
These steps fail safe: any problem gives a `::warning::` and the deploy goes ahead, and that build's files then reach only the versions that have them as static assets, as before this change.

Nothing deletes from `next-static/`.
A build is about 125 files and 4 to 6 MB, and a deploy uploads only the files it changed, so the prefix grows by at most about 6 MB a deploy (a few hundred MB after a hundred deploys); R2 storage is billed per GB-month after the free 10 GB.
A lifecycle rule on the `next-static/` prefix, deleting objects older than some number of days, is the owner's to add.
Make it well over 7 days plus the longest gap between deploys and how long a tab may stay open (90 days, say): the refresh keeps the live build's files younger than 7 days only while deploys keep happening.

The known limit: the version that was live before this change has no fallback, so the first deploy of it was still exposed in the new-page, old-location direction (its pages are covered the other way).
Every deploy after it is covered both ways, as long as the upload step worked.

## Old builds' caches

OpenNext keeps each build's cached pages and data in its own folder of the `net-trailers-opennext-cache` bucket (`incremental-cache/<build id>/`), and a Worker reads only its own build's.
After the live check, the workflow removes all but the newest two folders (`scripts/prune-build-cache.ts`): the build just deployed, and the one `wrangler rollback` goes back to.
It deletes nothing when the new build is not in the bucket or a file there is not in OpenNext's layout, it never lists `next-static/`, and a failure gives a warning without failing the deploy.
After a rollback of more than one build, the first visits fill that build's cache again.

## After each deploy

The deploy workflow then checks the live site as a signed-out visitor (`scripts/check-deploy.ts`).
After 15 seconds it requests the home page and every edge-cached public page every ten seconds, and sends two uncached requests with a cookie each round.
A page from an earlier build is expected while the deploy spreads, and with its files in R2 it loads fine.
What fails the check at any time is what a visitor notices: a page that is not a 200, has no `X-NetTrailers-Build` stamp, names no `/_next/static` files, or names one that does not load, or a cookie request with the wrong status.
The deploy counts as spread once every page is stamped with the version the deploy printed in two rounds in a row; if that has not happened within five minutes, the check fails too.
That is how the 2026-11-25 failure looked (an earlier build's page stored where the new build read it, `worker/edgeCache.ts`), so look for `edge_cache_build_mismatch` in Workers Logs.

Each round prints how many pages came from the deployed build and how many from an earlier one, how many build files failed to load, and how many loaded from R2 (the `X-NetTrailers-Static: r2` answers, counted when each file first loads); the end says how many seconds the deploy took to converge (also on the run's summary page).
A failed check fails the run.
There is no automatic second deploy any more: it only started another spreading window, and the files it was meant to repair now come from R2.
When a run fails, read the problems the check lists: a missing file on a page from either build means R2 did not have it either (see the "Copy this build's files to R2" step of the run that built that page), or the answering version has no fallback yet (the first deploy of it).
If visitors still get broken pages after the deploy has spread, roll back (below) or run the workflow again from the Actions tab.

To run the check by hand, read the live version with `npx wrangler deployments status`, then run `node scripts/check-deploy.ts --build <version id>`.
`--base` changes the address; `--settle`, `--interval` and `--limit` (seconds) and `--stable` (rounds in a row) change the timing.
It only sends GET requests.

## Deploy by hand

Log in once with `npx wrangler login`, export the build-time values, then run `npm run deploy`.
To check the Worker locally, run `npm run preview` and open http://localhost:8787.
To try the crons locally, run `npx wrangler dev --test-scheduled --var CRONS_ENABLED:true` after a build and open `http://localhost:8787/__scheduled?cron=0+2+*+*+MON`.

## Reading the logs

Workers Logs keeps every request (`observability` in `wrangler.jsonc`, `head_sampling_rate: 1`).
In the Cloudflare dashboard, open Workers & Pages, then the `net-trailers` Worker, then Logs.
To stream them live, run `npx wrangler tail net-trailers --format pretty`.
`--search` matches log messages only, not request URLs, so use `--status error` or no filter to see requests.
Failures log one JSON line with `event`, `reason` and `route`: Auth.js errors (magic-link sign-in) as `auth_error` with the error type (such as `CallbackRouteError` or `EmailSignInError`) and a masked message, and errors thrown in pages, route handlers or the proxy as `unhandled_exception` with the route (`instrumentation.ts`).
They never carry secrets, tokens, OAuth codes or state values, cookies, emails or other personal data.

## Testing a deployment

The deployed Worker uses the production database, so only read-only checks run against it: pages, the TMDB-backed API routes, the changelog, and the locked routes (`/api/cron/*` answers 401 without the secret).
Anything that writes (uploads, cron runs, sign-ups) is tested against a throwaway copy of the database instead: `turso db create net-trailers-cf-test --from-db net-trailers`, run the Worker locally with `CLOUDFLARE_INCLUDE_PROCESS_ENV=true` and that copy's URL and token in the environment, and `turso db destroy net-trailers-cf-test` afterwards.

## Roll back

Run `npx wrangler deployments list`, then `npx wrangler rollback` (or `npx wrangler rollback <version-id>`).
Fix forward afterwards by reverting the commit and deploying again.

A rollback has the mirror problem of a deploy: pages the newer version rendered (open tabs, and locations the rollback has not reached yet) ask for the newer build's files, which the restored version's static assets do not have.
The R2 fallback covers this too when the restored version has it (any version deployed after this change): the newer build's files were uploaded before it went live, and nothing deletes them.
Rolling back to a version from before the fallback leaves open pages of newer builds without their lazy chunks until they are reloaded.
The deploy check does not run for a rollback; check by hand with `node scripts/check-deploy.ts --build <restored version id>`.

## Moving off Vercel

Done on the Cloudflare side: the custom domain, `NEXT_PUBLIC_APP_URL` (email links, sitemap, metadata), email through Cloudflare, and the Cron Triggers.
The Vercel project `net-trailers` stopped deploying on 2026-11-03, and its production deployment became a redirect (step 1), which ended its crons; the Worker now runs them.
The ops decision is to keep Vercel projects as redirect-only (they hold the `*.vercel.app` name), not to delete them.
Status of the owner steps, as `docs/HANDOFF.md` records it:

1. **Turn the Vercel project into a redirect: done.**
   `net-trailers.vercel.app` redirects to `https://net-trailers.n8builds.dev`, and Vercel's crons stopped with it.
   The redirect is a `vercel.json` with one permanent redirect rule (`"source": "/:path(.*)"` to `"https://net-trailers.n8builds.dev/:path"`), deployed to the `net-trailers` Vercel project.
   Check it with `curl -sI https://net-trailers.vercel.app/search?q=x`: a 308 to `https://net-trailers.n8builds.dev/search?q=x`.
   Whether the Git repository is disconnected from that Vercel project is not recorded; check it in the Vercel project settings so a push never redeploys the app there.
2. **Rotating the Turso token is deliberately not planned.**
   The Worker still uses the token the retired Vercel deployment also held, and the owner decided on 2026-11-29 not to replace it unless there is a need.
   Do not rotate it without his word.
   If that changes, `turso db tokens invalidate net-trailers` followed by piping a new `turso db tokens create net-trailers` into `npx wrangler secret put TURSO_AUTH_TOKEN --name net-trailers` does it, and the site errors for the seconds between the two commands.
3. **Open: delete leftover email secrets.**
   Run `npx wrangler secret list --name net-trailers`; if `RESEND_API_KEY` is there, remove it with `npx wrangler secret delete RESEND_API_KEY --name net-trailers`.
   Remove any Resend and Brevo variables from the Vercel project too.

## Sign-in and admin

Sign-in is by emailed link (Auth.js email provider, `auth.ts`), plus GitHub as an extra option for visitors.
An account is an admin when its sign-in email is in `ADMIN_EMAILS` (`lib/admin.ts`).
A GitHub username never grants admin.

GitHub sign-in turns on only when both Worker secrets `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` are set (`lib/authConfig.ts`); the button in the sign-in modal appears only when `/api/auth/providers` lists `github`.
Set them from pass with `pass-env pipe net_trailers/AUTH_GITHUB_ID -- npx wrangler secret put AUTH_GITHUB_ID --name net-trailers`, and the same for `AUTH_GITHUB_SECRET`.
The GitHub OAuth App's callback URL is `https://net-trailers.n8builds.dev/api/auth/callback/github`.
The app asks for the `read:user user:email` scopes.

Account linking: a GitHub sign-in lands on the existing account with the same email, so the owner's email account and GitHub sign-in are one user (`allowDangerousEmailAccountLinking`, `lib/githubAuth.ts`).
The trade-off is that linking trusts GitHub's verification of the address.
To keep that safe, the email used is only the primary address GitHub marks verified (from `/user/emails`, never the free-text profile email), and a GitHub sign-in without one is refused.
Turnstile and the sign-in email limits guard the emailed-link request only; starting GitHub sign-in sends no email, so it spends none of those limits.

## Taking it down

Run `npx wrangler delete net-trailers`; the R2 buckets stay until `npx wrangler r2 bucket delete <name>`.
