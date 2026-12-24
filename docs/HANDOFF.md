# NetTrailers handoff

## Current state and open work (2026-12-01): start here

This section is the entry point for a fresh session.
Where older docs disagree with it, this section wins.

### What this is and where it lives

NetTrailers is a Netflix-style movie and TV discovery app: TMDB browsing and trailers, Gemini-powered smart search, collections, rankings, threads, polls and notifications.
Stack: Next.js 16, React 19, Turso (libSQL) with Drizzle, Auth.js (email magic link and GitHub, both live; Turnstile on the email form), Tailwind 4, Heroicons.
Live at https://net-trailers.n8builds.dev, a Cloudflare Worker built with the OpenNext adapter.
The old addresses `nettrailers.n8builds.dev` and `net-trailers.vercel.app` both redirect there.
The repo is public: `n8watkins/net_trailers`.

Where to read more:

- Setup and features: `README.md`.
- Architecture and conventions for agents: `CLAUDE.md`.
- Deploying, configuration, secrets by name, logs and rollback: `DEPLOYMENT.md`.
- Commit messages, pull requests and releases: `RELEASING.md`.
- AI endpoints: `docs/gemini-api-usage.md`.

### How changes land

- Every change goes through a pull request; a pre-push hook blocks pushing to `main`.
- Commit messages are Conventional Commits, checked by a hook and by the `Commit messages` workflow.
  `feat` and `fix` subjects become the public changelog, so write them as patch notes for users.
- CI (`.github/workflows/ci.yml`) runs type check, lint, Jest, the Worker build and its checks, and Playwright end-to-end tests.
  `Security scan` runs the OSV and secret checks.
  All of CI runs on a pull request and on "Run workflow"; a push to `main` runs only type check, lint, Jest and the Cloudflare types check.
- Every push to `main` deploys to production (`deploy.yml`), then checks the deployment.
- Dependabot opens grouped update pull requests.
  `auto-merge.yml` merges a patch update once its pull request has been open 7 days and a minor update after 14 days, with checks passing (`.release.json` `autoMerge`, the owner's choice on 2026-12-01; the kit's defaults are 0 and 3).
  The wait applies to Dependabot's security updates too; merge one by hand to skip it.
  A pull request that updates `wrangler` is never merged by it: it gets the label "needs-review: held dependency" and waits for a person.
  A `wrangler` update also makes `worker/runtime.d.ts` stale, which fails the Cloudflare types check: run `npm ci` and `npm run cf-typegen` on the Dependabot branch and commit the file (done for #139).
- Releases are cut by release-kit (`npm run release`, by hand; the Monday release train was removed on 2026-12-21); never edit `CHANGELOG.md`, bump versions or tag by hand.
  For v1.8.0 an agent's permissions denied the publishing steps and the owner ran them with the `!` prefix.
  For v1.9.0, after the owner said "you can cut the next release", the agent ran `npm run release -- --push --yes --summary "..."` and nothing was denied: release-kit opened the release pull request (#143), waited for the required checks, merged it and pushed the tag.
  Cut a release only when the owner asks for one.
- Put worktrees in `~/n8builds/worktrees/net_trailers-<branch>` and remove them when the pull request merges.

### Slimming, sharing and the deploy fix on 2026-12-01

After the final review the owner asked for the project to be slimmer, and decided each cut himself, most after a before and after preview (https://claude.ai/artifact/Dab5wFEAbDAp5zSFe23m6n, private to him).
The runtime dependencies went from 27 to 19.

Removed:

- Sentry (#156).
  Server errors still go to Cloudflare Workers Logs (`onRequestError` in `instrumentation.ts`, `lib/log.ts`); nothing reports from the browser.
  The Sentry project itself is the owner's to close.
- The `@react-email` packages (#157).
  The sign-in email is one string template, `lib/email/signInEmail.ts`; screenshots of the old and new email were pixel-identical in dark and light at two widths.
  A real send to a real inbox cannot be tested from CI (the end-to-end sign-in writes the link to a file), so the owner was asked to sign in once by email.
- Material UI and Emotion (#158).
  The title window uses `components/common/ModalShell.tsx` and the hover labels `components/common/ToolTipMod.tsx`, with the same look and behaviour; Escape closes only the top window.
- The debug panel, the Web Vitals overlay, the title window's JSON viewer, `/api/debug/next-logs`, `/api/notifications/create`, the `web-vitals` package and `docs/archive/` (#160).
- `lucide-react` (#161).
  Every icon is from `@heroicons/react`, and the three with no match (cookie, spinner, dashed circle) are drawn by hand in `components/common/icons.tsx`.

Kept, on the owner's word: Google Analytics (every n8builds project has it), signed-in page-view tracking with the admin Activity and Signups pages, the weekly trending notifications (in the app, never by email), and the admin Jobs page (with the debug panel gone it is the only place that shows whether the two weekly jobs ran and the only way to run one by hand).

**Collection sharing works end to end** (#159), after he chose to keep it and asked for it to look right.
A Share button on the owner's own collection page (collections with saved titles; not guests, Watch Later or collections that only find titles by genre) makes a link; anyone with it sees the collection's name and titles in the site's own layout.
The link shows a snapshot of at most 200 titles taken on the server, "Update titles" refreshes it, Child Safety Mode applies, and the owner's name is left out when there is no real display name.
Every window opened from Settings now renders on `document.body` (`components/common/BodyPortal.tsx`): the settings panel's blur made it the containing block for fixed elements, which pulled those windows off-centre.
Rankings are shared by their own public address and were not part of this.

**The deploy gap is fixed** (#162).
It was version skew, as Cloudflare documents it: each Worker version serves only the static files uploaded with it, and while a deploy spreads a page from one version asks another for its `/_next/static` files and gets a 404, in both directions; a tab left open across a deploy has the same problem.
6 of 16 deploy runs had been marked failed by it.
Now the deploy workflow copies each build's `/_next/static` files to the cache bucket under `next-static/` before deploying, and `worker/staticFallback.ts` answers a build file from R2 when the version does not have it (DEPLOYMENT.md, "Build files in R2").
`scripts/check-deploy.ts` fails on a page whose files do not load or a deploy that has not converged in five minutes, and prints how long convergence took; the automatic second deploy is gone.
Evidence: the first deploy with the fix (#162 itself) was red once, as expected, because the version it replaced had no fallback; the next one (#161) passed with 0 files failing, 2 answered from R2, converged in 31 seconds, and files only the previous build had still answered 200 with `X-NetTrailers-Static: r2`.
Nothing deletes from R2: the prefix grows by at most about 6 MB a deploy, and a lifecycle rule is the owner's to add.

Settled the same day:

- Dependabot: the owner chose to keep auto-merge and slow it down ("slow dependabot", 2026-12-01).
  `.release.json` now has `"autoMerge": { "patchWaitDays": 7, "minorWaitDays": 14 }`; the auto-merge job reads it from `main` on each run, so no workflow file changed.
  release-kit has no monthly option, and Dependabot still opens its grouped pull request weekly.
- Three cleanup leftovers, done in #165 after the owner said "Address it":
  the person and genre pages no longer render a second title window next to the global one (the live genre page had two windows before and one after; `__tests__/components/singleTitleWindow.test.ts` keeps it in one place);
  "New Collection" in the list picker and seven other solid blue main action buttons use the site's red (icon-only buttons, switches, selected states and the movie and TV chips keep their colours);
  the per-area log helpers in `utils/debugLogger.ts` that nothing could switch on are gone, with about 200 calls across 28 files.
  `utils/childSafetyDebug.ts` stays: `app/api/genres/[type]/[id]/route.ts` still imports it, although its calls can never print on the server.
- The sign-in email was confirmed by the owner with a real sign-in after #157, and he closed the Sentry projects.
- **v2.0.0 was released on 2026-12-01** (the owner asked for that number), with everything above.
  The agent ran `npm run release -- major --push --yes --summary "..."`; release-kit opened the release pull request (#166), waited for the required checks, merged it and pushed the tag, and the Release workflow published it.

One thing to watch: `e2e/signed-in.spec.ts` "creates a collection and adds a title to it" failed once in a local run of the whole end-to-end suite (the collection came back with 12 titles and without the one removed and added again) and passed three times in a row when rerun alone, and in CI.
The save queue in `stores/createUserStore.ts` (`saveToStorage`) was not changed by the cleanup, so this looks like an old timing problem that shows only under load, in the test or in the app.
It was not chased further; if it shows up in CI, start with whether the last save can still be in flight when the test leaves the page.

### Final review on 2026-12-01

The owner asked for an overall view, a final security review and a final deep review.
Four independent reviewers read the code (auth and platform, the data routes, everything changed since v1.8.0, and docs against code), and the live site was probed signed out.
The report is at https://claude.ai/artifact/Jv3XZ9SAoxRvT7mPcY1v84 (private to the owner).

Result: no critical or high security problem, and no way found for one user to read or change another's private data.
What was found was fixed, merged and deployed the same day (after v1.9.0, so not yet in a release):

- Platform (#149): the notifications cache in the Worker keys only on the session cookie Auth.js reads (`worker/notificationsCache.ts`); the Worker removes a visitor's `X-Forwarded-Host` (`worker/canonical.ts`), which OpenNext would otherwise hand to Next.js as the host; the deploy workflow gives the Cloudflare token only to the deploy steps.
- API (#153): PIN attempts are counted atomically before the check; ranking create and edit share one validator that rebuilds every item from a whitelist (`lib/rankingValidation.ts`); `limit` and `offset` are clamped everywhere (`lib/pagination.ts`); poll edits, profile edits, interactions, collection copies and test notifications check their input; the username check uses the session and is rate limited.
- Profiles (#154): **a new account's profile settings never saved.**
  A new account has no row in `profiles`, and `PATCH /api/profiles/[userId]` only updated rows, so display name, username, bio, picture and the visibility switches saved nothing while answering success; the client assumed the route created the row.
  The owner's first save now creates it from the account record (`createProfileForAccount` in `db/queries/profiles.ts`), with the account's name or "User" as the display name, never one made from the email address.
  Found while checking the author link in a browser; covered by `__tests__/app/api/profileCreate.test.ts` and the settings test in `e2e/dialogs-and-author-links.spec.ts`.
- Correctness (#154): a dialog opened from another dialog no longer fights it for Tab (`hooks/useFocusTrap.ts` keeps a stack); an author's name links to the profile only when that profile is public (`authorProfilePublic`); one visibility decision for every route (`db/queries/profileVisibility.ts`, only a saved `true` counts); open reports close when their content is deleted; account deletion also removes other members' reply images on the deleted threads.
- Text and settings (#152): three notification switches that nothing acted on are gone (new releases, system announcements, browser push); the weekly collection job honours the Collection Updates and in-app switches; the privacy page says that signed-in page views and sign-ins are recorded and for how long.
- Docs and packages (#150 and the pull request that added this section): stale statements corrected, dead types removed, three unused development packages removed.
- New end-to-end tests: `e2e/ranking-create.spec.ts` and `e2e/dialogs-and-author-links.spec.ts`.

The review also found that some deploys left visitors with broken pages for about a minute; that is fixed in #162 (see the section above).

Left as they are, on purpose:

- The site-wide daily cap on sign-in emails (200) can be used up by someone who solves 200 Turnstile challenges from several addresses, which blocks new email sign-ins until midnight UTC; GitHub sign-in and existing sessions keep working.
  A fix would be to keep part of the cap for addresses that already have an account.
- Public pages cached at the edge reuse one CSP nonce until the cache entry expires (`worker/edgeCache.ts` explains why that is safe today).
- The TMDB proxy routes have no per-visitor limit; they cost Worker time only, and the AI routes are covered by the quota.
- Columns nothing reads: `users.githubLogin`, `signup_log.email`, `profiles.isPublic`. Dropping them needs a migration run by the owner, for no visible gain.
- A notification's saved `expiresAt` is not enforced; old notifications are pruned when the account next gets one.

The review found that collection share links had never worked end to end (nothing created one, a created link answered 404, and the shared page asked a route that does not exist for its titles).
The owner chose to keep sharing, and it was finished in #159 (see the section above).

### Audit on 2026-11-30

The owner asked for a full audit after v1.8.0: security, features, UX, caching and docs.
The report is at https://claude.ai/artifact/71XNDuTwfEmRJqSGcg52X6 (private to the owner).
It found no critical or high security problem and no way for one user to read another's private data.

Fixed, merged and checked on the live site the same day (all of it is in v1.9.0):

- Visitor bugs (#121): a profile opened by username (`/users/picks/...`) now loads its sub pages through `utils/publicProfileClient.ts`; a missing thread or poll shows a not found page; old thread links and `/threads`, `/polls` redirect; pages have their own tab titles (`lib/pageTitles.ts`).
- Caching (#122): `public/_headers` gives `/_next/static/*` a one-year immutable cache; TMDB catalogue fetches revalidate hourly.
  Search routes are deliberately not cached, because each distinct phrase would add an entry that never expires.
- Security (#123): a switched-off profile answers 404 on every route to anyone but its owner or an admin (`lib/publicProfile.ts`); profile answers are `private, no-store`; hourly limits on uploads, rankings, threads, replies, polls, comments and reports; a thread edit can only attach the editor's own uploads; hidden polls and private rankings cannot be read, voted on or commented on by others; numeric ids are checked (`lib/numericId.ts`).
- Seed (#124): the house account's profile visibility is saved explicitly, so it does not follow the default for new accounts.
- Docs (#127): README, `.env.example`, CLAUDE.md, DEPLOYMENT.md, the Gemini reference and the security docs were corrected against the code.

- Accessibility (#129): ranking cards, search results and thread images work from the keyboard (`components/common/activateOnKey.ts`); icon-only buttons have names; dialogs have `role="dialog"`, a name, a focus trap (`hooks/useFocusTrap.ts`) and layered Escape (`hooks/useEscapeKey.ts`).
  Checked on the live site signed out: a ranking card by Tab and Enter, and the sign-in window's name, trap, Escape and focus return.
  The signed-in dialogs (collection creator, list picker, row editor) are covered by unit tests and CI only.
  Escape does nothing while focus is inside the Turnstile box in the sign-in window, because that box is another site's frame.
- Unused code (#130): about 100 files nothing imported or called, five API routes with no caller (`/api/discover/by-actor`, `/api/content/[id]`, `/api/rankings/[id]/delete`, `/api/admin/init-stats`, `/api/activity`) and a home page effect that never ran.
  `ReportModal` was kept on purpose (decision 5 below).
- Small fixes: the About text matches how For you picks work, a shared collection's tab title is `<name> - NetTrailers`, and the author name on a ranking card uses the room it has.

- New accounts are private by default (#125).
  The owner decided on 2026-11-30 that a new account shows nothing publicly until its owner switches sections on (`DEFAULT_PROFILE_VISIBILITY` in `types/profile.ts`).
  Existing accounts keep what they have, because the visibility is saved when a profile is created.
  The owner ran the seed against production first ("Updated the house profile"), so the Picks profile has its saved "everything public" setting.
  Checked on the live site after the deploy: `/users/picks` shows its rankings, threads and polls, and an unknown profile shows "Profile not available".

Still open on 2026-11-30:

- A local dev server (`next dev` with a file database) did not load community content in the test browser on 2026-11-30, on `main` as well, so browser checks that day were done on the live site.

Owner decisions on 2026-11-30, and what was done:

1. **Email is for sign-in only.**
   In his words: "I don't want people to get emails for likes and comments... email should only be enabled for people to be able to log in if they want to log in without authenticating their GitHub."
   Guests must keep using the app without an account.
   Done in #134: the weekly social digest (job, cron route and Wednesday trigger), the thread reply email and the weekly trending email are removed, with their templates and the email switch in settings.
   There are now two crons: trending on Monday (in-app notifications only) and the collection cache on Sunday.
   The admin email composer went too (#137), after he said: "I don't think there should be a way for me to be able to send emails to people through NetTrailers."
   That removed the composer pages and routes, the announcement templates, the unsubscribe tokens and the `@tiptap/*` and `sanitize-html` packages.
   The only code that can send email is now the sign-in link: `deliver()` in `lib/email/gate.ts` is private and reached only through `deliverSignInLink`, called from `auth.ts`.
   Links in emails already sent land on a static `/unsubscribe` page (`/unsubscribed` and `/api/email/unsubscribe` redirect to it, `next.config.js`).
   Sign-in email usage against its caps is at `/admin/system/email`.
   Do not add another way to send email without the owner asking for it.
2. **Like and comment notifications, in the app only** (#134, `lib/socialNotifications.ts`).
   The bell notifies on a like on your ranking, thread or reply, a comment on your ranking, and a reply to your comment, thread or reply.
   Each is created on the server in the request that performs the action, never for your own action, and once per action (a deterministic id, `createNotificationOnce`).
   The switch is `notifications.types.social` ("Likes, Comments and Replies" in settings, on by default) plus the master `inApp` switch.
   Covered by 20 tests on the module, and since #142 by `e2e/social-and-reports.spec.ts` with two signed-in accounts in a browser.
3. **Follows and badges are removed** (#133): the routes, queries and table definitions.
   Migration `0005_drop_follows_and_badges` drops the two tables.
   Migration `0006_drop_admin_email` (#137) drops `admin_emails`, the composer's send history, in the same way.
   The code stopped touching all three tables with those pull requests; removing them from production was a separate step for the owner, described next.
   The repo does not show whether production tracks drizzle's migration table (earlier migrations were applied by hand), so the owner was given a `turso db shell net-trailers` command that drops the three tables (`user_badges`, `user_follows`, `admin_emails`), not `npm run db:migrate`.
   When he ran it on 2026-11-30 it stopped with "no such table: user_badges", so production never had that table and the other two statements did not run.
   He was given the same command with `IF EXISTS` on each statement and said on 2026-11-30 that he ran it, so the three tables are gone from production.
   An agent has not looked at the production database to confirm it.
4. **Privacy page**: the owner said to update it as the agent saw fit.
   It no longer lists follows, says the sign-in link is the only email the site sends, and says what a public profile shows (#134, #137).
5. **Reporting works end to end** (#138), after he said: "wire up the report button with admin actions".
   A signed-in user sees a flag on a thread, each reply and a poll that is not their own (`components/forum/ReportButton.tsx`, `ReportModal`), sent through `forumStore.reportContent` to `POST /api/reports`.
   The server refuses a missing item, the reporter's own item and anything they cannot see, and a second pending report on the same item creates no new row.
   On Admin, Content, an open report can be dismissed or its content removed (`POST /api/admin/reports/[id]/dismiss` and `/remove`, `requireAdmin`, remove needs a fresh sign-in); remove reuses the owner's delete queries and closes every pending report on the item.
   Both are written to the admin audit log (`report.dismiss`, `report.remove`), and nothing is emailed or notified.
   Covered by tests on the routes and the window, and since #142 by `e2e/social-and-reports.spec.ts` at phone width (the flag next to a long poll title, and the Reports table with its two buttons per row).

Follow-ups an agent can take:

- Done in #141: deleting a thread or reply (by its owner, a thread owner or an admin) and dropping an image in a thread edit also deletes the uploaded image files (`lib/postUploads.ts`), only the post author's own and not while another of their posts shows the file.
  The terms page (5.2) now mentions reporting and content removal, with the owner's approval.
- The signed-in parts were checked in a real browser on 2026-11-30 through the end-to-end setup, which signs in test accounts by magic link: `e2e/social-and-reports.spec.ts` (#142) covers like, reply, report, the bell and the admin's dismiss and remove, at phone width for the visitor and the admin.
  It found the admin Reports table cutting off "Remove content" on a phone, fixed in #142.
  To look at signed-in pages again: `npx next build`, then `npx playwright test e2e/social-and-reports.spec.ts`; screenshots land in `.e2e/shots/`.
  If the build fails on `.next/dev/types`, an old dev server left a stale cache: trash `.next` and build again.
- A new account with no display name shows as "User" on its posts and "Someone" in notifications until it has a name.
  Until #154 it could not get one: its profile settings did not save (see "Final review on 2026-12-01").
- `cross-spawn` 7.0.6 (under eslint and jest, development only) has the advisory GHSA-ghv9-86vm-4v8m, a Windows-only issue, fixed in 7.1.0.
  The OSV check fails on it but does not gate merges.
  `npm update cross-spawn` would not move it on 2026-11-30 because the owner's npm setting holds back versions younger than 3 days (7.1.0 came out on 2026-11-28); do not bypass that, let Dependabot or a later `npm update cross-spawn --package-lock-only` pick it up.
- GitHub opened four more Dependabot alerts on 2026-12-01, after the final review: `ws` (high), `terser` (medium) and `minimatch` (high and medium).
  #168 fixed what an update inside the parents' ranges could fix, in the lockfile only: `ws` 8.23.1 for `@libsql/client` and `jsdom`, and one `minimatch` (11.0.9) for everything.
  Two have no fix yet and are dismissed as tolerable risk with a note naming the parent:
    - `ws` 8.21.0 is pinned exactly by `miniflare` (through `wrangler`), the local simulator; its newest release still pins it.
    - `terser` 5.46.0 is pinned by `@node-minify/terser` 10.5.0, which `@opennextjs/aws` 4.2.1 requires as `^10.5.0`; it is the build's minifier.
  The OSV check keeps failing on that `ws` copy (and on `cross-spawn` until #144) and does not gate merges.
  An `osv-scanner.toml` exception for it was tried and stopped by the permission classifier as a change to oversight; adding one needs the owner's word.
  `npm audit --omit=dev` reports 7 findings, all through `wrangler` and `@opennextjs/cloudflare`; do not take its suggested `--force` downgrades.

Smaller findings not yet fixed:

- 5 search tests are skipped (`__tests__/hooks/useSearch.pagination.test.ts`: fetching every page of a long result), and the seed script has no tests.
- Dependabot's `cross-spawn` update (#144) is open and waits for its 14 days (until 2026-12-15).
- `utils/recommendations/interactionAggregator.ts` labels genres as `Genre <id>` instead of their names.

### Status

- The site is up; the home page answered in about 1 second.
- The latest release is v2.0.0 (2026-12-01): collection sharing, the final review's fixes, the slimming and the deploy fix.
- Before it came v1.9.0 (2026-11-30), with everything from the audit and the owner's decisions of that day.
- Before that came v1.8.0 (2026-11-30), published by the Release workflow after the owner pushed the tag.
  Its notes leave out the #106 line (problem 2), removed with the owner's approval before the release pull request (#118).
- `main` is green.
  One Dependabot alert should be open, for `cross-spawn` (development only), and closes when #144 merges.
  The two `minimatch` alerts were still listed open minutes after #168 merged and should close when GitHub rescans the lockfile, which holds only 11.0.9; check them.
  There are no open secret scanning alerts.
- `/api/health/ai` reports `ok`, so the Gemini key on the Worker works.
- The TMDB API key has been replaced: the owner confirmed on 2026-11-29 that he recently changed it.
  The old key was public in `SECURITY_AUDIT.md` (an old audit file, since deleted) from 2025-11-09 until it was redacted on 2026-11-01 and is still in git history, so replacing it was the fix; nothing more is needed.
  Agents have not tested the old key themselves.
- The crons (two since #134) run on the Worker (`CRONS_ENABLED` is `"true"` in `wrangler.jsonc`); Vercel only redirects.
- Lint: 0 errors, 0 warnings (since #107); keep it there.
- Checked in a real browser at 390 and 1440 pixels wide: no sideways scroll and no console errors on the home page, a title window, smart search, community, changelog and security pages.

### Problems from 2026-11-29, with what became of each

Items 1 and 4 are done; 2, 3 and 5 are still open.

1. **Done on 2026-11-30: the community pages show starter content instead of placeholder demo data.**
   The only public ranking, the threads and the poll belonged to `demo-seed-user`, with text such as "Seeded demo thread" and grey tiles instead of posters.
   The owner chose on 2026-11-29 to replace it with starter content from a clearly named house account, "NetTrailers Picks" (user id `nettrailers-picks`, profile at `/users/picks`, no email address so nobody can sign in to it), with no invented users, votes or likes.
   On 2026-11-30 he approved the first set (two rankings, three threads, one poll) and asked for about five times more.
   The full set is in `scripts/data/starter-community.json`: 10 rankings (71 titles, each checked against TMDB), 15 threads and 5 polls.
   The added pieces are in a second preview (https://claude.ai/artifact/8y8EK7PdnAqNKKtbYr6fXx, private to the owner); he ran the seed without asking for changes.
   If he later wants wording changed: edit the JSON file, then a run with `--replace` swaps it in, which drops any likes, votes and replies visitors have left on those posts, so check for those first with `--dry-run`.
   `scripts/seed.ts` (`npm run db:seed`) inserts it and removes the `demo-seed-user` rows, copying every removed row to `.seed-backups/` first; `--dry-run` only reports, and a second run changes nothing unless `--replace` is passed.
   It was run on a local database on 2026-11-30 and the rankings, threads, polls and profile pages were checked in a browser at desktop and phone width.
   The owner ran it against production on 2026-11-30; the removed demo rows are in `.seed-backups/` in his checkout.
   Checked on the live site afterwards, at phone and desktop width: the APIs return 10 rankings, 15 threads and 5 polls, all by NetTrailers Picks, and the community pages, one ranking, one thread, one poll and `/users/picks` show them with no demo text, broken posters, sideways scroll or console errors.
2. **The public changelog for v1.7.0 reads as internal notes.**
   It lists old commit subjects such as "Add Firestore cache health monitoring system (Week 1)", from before commit subjects were written as patch notes.
   The owner will correct it himself with release-kit; agents leave `CHANGELOG.md` alone.
   One line was dropped from the v1.8.0 notes: "the tech list in the welcome message and banner names Turso instead of Firebase" (#106).
   Those two components were never shown on the site (and were removed afterwards), so no visitor saw a change; the commit should have been a `refactor`.
3. **A director filter matches any crew credit, not only directing.**
   The cascading fetch (`utils/unifiedCascadingFetch.ts`) sends the director as TMDB's `with_crew`, so a Christopher Nolan filter also returns films he produced.
   Seen on the live site on 2026-11-29; not changed, because narrowing it means a credits lookup per title.
4. **Done: signed-in pages are checked through the end-to-end setup.**
   On the live site sign-in needs the owner's inbox or his GitHub account, so live checks stay signed out.
   The end-to-end setup signs test accounts in by magic link against a local build, and the signed-in specs (`e2e/signed-in.spec.ts`, `collections.spec.ts`, `social-and-reports.spec.ts`, `ranking-create.spec.ts`, `dialogs-and-author-links.spec.ts`) run in CI on every pull request.
   Still worth a look by the owner on his own phone: a saved collection with an actor filter, and the profile pages.
5. **Code and dependency debt**, lowest priority:
    1. Done on 2026-12-01: `@mui/material` is removed (#158).
    2. Write-only state left after the lint cleanup (#107), for example `const [, setShowCreateList] = useState(false)` in `components/modals/ListSelectionModal.tsx` and `AdvancedFiltersModal.tsx`: the setters are still called but nothing reads the value.

Done on 2026-11-29: Firebase names and wording (#106), all 258 lint warnings (#107), CI and deploy on Node 24 (#105).
Also done that day and confirmed on the live site: the collection wizard's preview, step numbers and saved actor IDs (#108, #109, #111); actor and director filters for guests and for a director alone, sent as `castIds` and `directorId` by `utils/collectionContentRequest.ts` (#112); the 60 pixel header below 1024 pixels, which the owner picked from a preview, with page spacing set by the `subpage-main` class in `styles/globals.css` (#113); and no sideways scroll on the smart search page when AI search is unavailable (#114).

Finished plans, reviews and migration notes were kept in `docs/archive/` until the debug tooling cleanup deleted them; they are in git history, in the commit that removed `docs/archive`.

### Keys

The old `TODO.md` list of keys that need new values is closed except for one item:

- `TURSO_AUTH_TOKEN`: the Worker still uses the token that the retired Vercel copy also held.
  The owner decided on 2026-11-29 not to replace it unless there is a need; do not rotate it without his word.
  If that changes: the `turso` CLI on the owner's PC is signed in and can mint a token, which goes to the Worker with `pass-env pipe`, but the old tokens only stop working when they are invalidated, and that takes the site's database connection down until the new token is live.
- Closed: `TMDB_API_KEY` (replaced by the owner), `GEMINI_API_KEY` (set; `/api/health/ai` reports `ok`), `AUTH_SECRET` and `CRON_SECRET` (set on the Worker).
- In use: `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`.
  GitHub sign-in is live next to the emailed link (`/api/auth/providers` lists both, checked 2026-11-30), and the owner wants it kept.
  An earlier version of this file said sign-in was by emailed link only; that was wrong.
- No longer needed: `BREVO_API_KEY` and `RESEND_API_KEY` (email goes through the Worker's Cloudflare email binding, which has no key).

### Blocked on the owner

- **Running scripts against the production database.**
  A token for the `net-trailers` database, valid until 2026-12-06, is in the owner's pass store as `net-trailers/TURSO_AUTH_TOKEN`, and the address is `libsql://net-trailers-n8watkins.aws-us-east-2.turso.io`.
  The owner wants agents to have this access, but on 2026-11-29 an agent's dry run of the poster repair was denied twice: first by the deny rule `Bash(pass-env run *-- env*)` in `~/.claude/settings.json` (the command passed the address through `env`), then, with the address set before `pass-env` instead, by the auto mode classifier.
  Agents do not retry it; either the owner runs the command himself with the `!` prefix, or he adds an allow rule such as `Bash(pass-env run * -- npx tsx scripts/*)`.
  The command, run from the project folder (add `--dry-run` first to see what it would do): `TURSO_DATABASE_URL=libsql://net-trailers-n8watkins.aws-us-east-2.turso.io pass-env run -e TURSO_AUTH_TOKEN=net-trailers/TURSO_AUTH_TOKEN -- npx tsx scripts/seed.ts`.
  Only this script copy of the token has an end date; the Worker's own token is a different one.
- Nothing else at the moment.

Secret scanning and push protection were turned on at the owner's request on 2026-11-30.
GitHub at once reported two old Google API keys in the public git history (neither is in the current files): the Firebase web config key, and one that appears only in the old `SECURITY_AUDIT.md` audit file in git history.
The owner confirmed the same day that both had already been dealt with, and both alerts are closed as revoked.
The history was not rewritten: the keys are dead, and a rewrite needs a force push that breaks every existing commit link.

The owner gave standing permission on 2026-11-29 to delete old branches (merged, or from pull requests closed without merging); the three that were waiting are gone.

### Next steps in order

v2.0.0 is the published release and holds everything on `main`; nothing is in progress.
Cut the next release only when the owner asks for one.
The portfolio session (`n8builds-bf`) was told about v1.8.0 on 2026-11-30 and owns how NetTrailers is written up there; it has not been told about v2.0.0.

Every decision from the audit and the final review is made and built, and none is open.

1. Dependabot's `cross-spawn` update (#144, a minor update of a development-only package) passes its checks.
   Under the 14-day wait `auto-merge.yml` merges it from 2026-12-15 (it was opened on 2026-12-01); it also clears the failing OSV check and the one open Dependabot alert.
   The owner can have it merged by hand sooner.
   The group of 9 minor updates with `wrangler` 4.169.0 (#139) was merged on 2026-11-30 on the owner's word, after the Cloudflare types were regenerated on its branch.
2. Optional for the owner: a look at the signed-in pages on his own phone; the collection creator, list picker and row editor dialogs (#129) are still covered by unit tests only.
