# NetTrailers handoff

## Current state and open work (2026-11-30): start here

This section is the entry point for a fresh session.
Where older docs disagree with it, this section wins.

### What this is and where it lives

NetTrailers is a Netflix-style movie and TV discovery app: TMDB browsing and trailers, Gemini-powered smart search, collections, rankings, threads, polls and notifications.
Stack: Next.js 16, React 19, Turso (libSQL) with Drizzle, Auth.js (email magic link and GitHub, both live; Turnstile on the email form), Sentry, Tailwind 4 plus MUI.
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
- Every push to `main` deploys to production (`deploy.yml`), then checks the deployment.
- Dependabot opens grouped update pull requests.
  `auto-merge.yml` merges patch updates once checks pass and minor updates after they have been open 3 days.
- Releases are cut by release-kit (`npm run release`, or the Monday release train); never edit `CHANGELOG.md`, bump versions or tag by hand.
  An agent can run `npm run release -- --dry-run` and make the local release commit, but on 2026-11-30 its permissions denied the publishing steps (amending the release commit, deleting the local tag, pushing the `release/vX.Y.Z` branch), and it did not attempt the tag push.
  The owner ran those with the `!` prefix; the agent watched the checks, merged the release pull request and confirmed the Release workflow.
- Put worktrees in `~/n8builds/worktrees/net_trailers-<branch>` and remove them when the pull request merges.

### Audit on 2026-11-30

The owner asked for a full audit after v1.8.0: security, features, UX, caching and docs.
The report is at https://claude.ai/artifact/71XNDuTwfEmRJqSGcg52X6 (private to the owner).
It found no critical or high security problem and no way for one user to read another's private data.

Fixed, merged and checked on the live site the same day (not yet in a release; the next release is the owner's to cut):

- Visitor bugs (#121): a profile opened by username (`/users/picks/...`) now loads its sub pages through `utils/publicProfileClient.ts`; a missing thread or poll shows a not found page; old thread links and `/threads`, `/polls` redirect; pages have their own tab titles (`lib/pageTitles.ts`).
- Caching (#122): `public/_headers` gives `/_next/static/*` a one-year immutable cache; TMDB catalogue fetches revalidate hourly.
  Search routes are deliberately not cached, because each distinct phrase would add an entry that never expires.
- Security (#123): a switched-off profile answers 404 on every route to anyone but its owner or an admin (`lib/publicProfile.ts`); profile answers are `private, no-store`; hourly limits on uploads, rankings, threads, replies, polls, comments and reports; a thread edit can only attach the editor's own uploads; hidden polls and private rankings cannot be read, voted on or commented on by others; numeric ids are checked (`lib/numericId.ts`); the unsubscribe token lookup is rate limited.
- Seed (#124): the house account's profile visibility is saved explicitly, so it does not follow the default for new accounts.
- Docs (#127): README, `.env.example`, CLAUDE.md, DEPLOYMENT.md, the Gemini reference and the security docs were corrected against the code.

- Accessibility (#129): ranking cards, search results and thread images work from the keyboard (`components/common/activateOnKey.ts`); icon-only buttons have names; dialogs have `role="dialog"`, a name, a focus trap (`hooks/useFocusTrap.ts`) and layered Escape (`hooks/useEscapeKey.ts`).
  Checked on the live site signed out: a ranking card by Tab and Enter, and the sign-in window's name, trap, Escape and focus return.
  The signed-in dialogs (collection creator, list picker, row editor) are covered by unit tests and CI only.
  Escape does nothing while focus is inside the Turnstile box in the sign-in window, because that box is another site's frame.
- Unused code (#130): about 100 files nothing imported or called, five API routes with no caller (`/api/discover/by-actor`, `/api/content/[id]`, `/api/rankings/[id]/delete`, `/api/admin/init-stats`, `/api/activity`) and a home page effect that never ran.
  `ReportModal` was kept on purpose (decision 2 below).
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
   The only code that can send email is the sign-in link and the admin composer, both through `lib/email/gate.ts`.
2. **Like and comment notifications, in the app only** (#134, `lib/socialNotifications.ts`).
   The bell notifies on a like on your ranking, thread or reply, a comment on your ranking, and a reply to your comment, thread or reply.
   Each is created on the server in the request that performs the action, never for your own action, and once per action (a deterministic id, `createNotificationOnce`).
   The switch is `notifications.types.social` ("Likes, Comments and Replies" in settings, on by default) plus the master `inApp` switch.
   Covered by 20 tests on the module; not clicked through in a browser, because that needs two signed-in accounts.
3. **Follows and badges are removed** (#133): the routes, queries and table definitions.
   Migration `0005_drop_follows_and_badges` drops the two tables.
   Production still has them until the owner drops them; the code no longer touches them, so nothing depends on it.
   The repo does not show whether production tracks drizzle's migration table (earlier migrations were applied by hand), so the owner was given the `turso db shell net-trailers` commands to count the rows and drop the two tables, not `npm run db:migrate`.
4. **Privacy page**: the owner said to update it as the agent saw fit.
   It no longer lists follows, says the site sends no automatic emails about activity, and says what a public profile shows (#134).

Still for the owner to decide:

1. The admin email composer (`/admin`, `app/api/admin/email/**`).
   It only emails accounts with `notifications.email === true` (`lib/admin/recipients.ts`), and the switch that set it is gone, so it reaches only accounts that opted in before 2026-11-30.
   Options given to him: remove it (the agent's pick), keep it as it is, or keep it with one "announcements" opt-in.
   If it is removed, the unsubscribe page and tokens and the privacy sentence about announcements go too.
2. Reporting: `ReportModal` exists but no button opens it, and admins have no actions on a report.
   Attach it and add admin actions (the agent's pick) or stop claiming it.

Smaller findings not yet fixed:

- 5 search tests are skipped, and the seed script has no tests.
- Dependabot's #120 (13 minor updates) is open and waits for its 3 days.

### Status on 2026-11-29

- The site is up; the home page answered in about 1 second.
- The latest release is v1.8.0 (2026-11-30), published by the Release workflow after the owner pushed the tag.
  Its notes leave out the #106 line (problem 2), removed with the owner's approval before the release pull request (#118).
- `main` is green and there are no open Dependabot alerts.
- `/api/health/ai` reports `ok`, so the Gemini key on the Worker works.
- The TMDB API key has been replaced: the owner confirmed on 2026-11-29 that he recently changed it.
  The old key was public in `docs/archive/security/SECURITY_AUDIT.md` from 2025-11-09 until it was redacted on 2026-11-01 and is still in git history, so replacing it was the fix; nothing more is needed.
  Agents have not tested the old key themselves.
- The crons (two since #134) run on the Worker (`CRONS_ENABLED` is `"true"` in `wrangler.jsonc`); Vercel only redirects.
- Lint: 0 errors, 0 warnings (since #107); keep it there.
- Checked in a real browser at 390 and 1440 pixels wide: no sideways scroll and no console errors on the home page, a title window, smart search, community, changelog and security pages.

### Open problems, highest first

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
4. **Signed-in pages have not been checked by an agent.**
   Sign-in needs the owner's inbox or his GitHub account, so every browser check in this file is signed out.
   Worth a look by the owner after #112 and #113: a saved collection with an actor filter, and the profile pages at phone width.
5. **Code and dependency debt**, lowest priority:
    1. `@mui/material` sits alongside Tailwind and is a candidate for removal.
    2. Write-only state left after the lint cleanup (#107), for example `const [, setShowCreateList] = useState(false)` in `components/modals/ListSelectionModal.tsx` and `AdvancedFiltersModal.tsx`: the setters are still called but nothing reads the value.

Done on 2026-11-29: Firebase names and wording (#106), all 258 lint warnings (#107), CI and deploy on Node 24 (#105).
Also done that day and confirmed on the live site: the collection wizard's preview, step numbers and saved actor IDs (#108, #109, #111); actor and director filters for guests and for a director alone, sent as `castIds` and `directorId` by `utils/collectionContentRequest.ts` (#112); the 60 pixel header below 1024 pixels, which the owner picked from a preview, with page spacing set by the `subpage-main` class in `styles/globals.css` (#113); and no sideways scroll on the smart search page when AI search is unavailable (#114).

Finished plans, reviews and migration notes were moved to `docs/archive/` on 2026-11-29 (`docs/archive/README.md`); nothing there is current.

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
GitHub at once reported two old Google API keys in the public git history (neither is in the current files): the Firebase web config key, and one that appears only in `docs/archive/security/SECURITY_AUDIT.md`.
The owner confirmed the same day that both had already been dealt with, and both alerts are closed as revoked.
The history was not rewritten: the keys are dead, and a rewrite needs a force push that breaks every existing commit link.

The owner gave standing permission on 2026-11-29 to delete old branches (merged, or from pull requests closed without merging); the three that were waiting are gone.

### Next steps in order

v1.8.0 is the published release, and the portfolio session (`n8builds-bf`) was told on 2026-11-30.
The audit fixes above landed after it.

Every audit fix an agent could make is merged and live; nothing is in progress.

1. Owner: the two decisions still open under "Audit on 2026-11-30" (the admin email composer, reporting), and dropping the `user_follows` and `user_badges` tables in production.
2. Owner: cut the next release when he wants the fixes in the public changelog (the agent cannot run the publishing steps).
3. Optional for the owner: a look at the signed-in pages (problem 4), including the signed-in dialogs after #129.
