# NetTrailers handoff

## Current state and open work (2026-11-29): start here

This section is the entry point for a fresh session.
Where older docs disagree with it, this section wins.

### What this is and where it lives

NetTrailers is a Netflix-style movie and TV discovery app: TMDB browsing and trailers, Gemini-powered smart search, collections, rankings, threads, polls and notifications.
Stack: Next.js 16, React 19, Turso (libSQL) with Drizzle, Auth.js (email magic link, Turnstile on the form), Sentry, Tailwind 4 plus MUI.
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
- Put worktrees in `~/n8builds/worktrees/net_trailers-<branch>` and remove them when the pull request merges.

### Status on 2026-11-29

- The site is up; the home page answered in about 1 second.
- The latest release is v1.7.0 (2026-11-27).
- `main` is green and there are no open Dependabot alerts.
- `/api/health/ai` reports `ok`, so the Gemini key on the Worker works.
- The TMDB API key has been replaced: the owner confirmed on 2026-11-29 that he recently changed it.
  The old key was public in `docs/archive/security/SECURITY_AUDIT.md` from 2025-11-09 until it was redacted on 2026-11-01 and is still in git history, so replacing it was the fix; nothing more is needed.
  Agents have not tested the old key themselves.
- The three crons run on the Worker (`CRONS_ENABLED` is `"true"` in `wrangler.jsonc`); Vercel only redirects.
- Lint: 0 errors, 0 warnings (since #107); keep it there.
- Checked in a real browser at 390 and 1440 pixels wide: no sideways scroll and no console errors on the home page, a title window, smart search, community, changelog and security pages.

### Open problems, highest first

1. **The community pages show placeholder demo data.**
   The only public ranking, the threads and the poll belong to `demo-seed-user`, with text such as "Seeded demo thread" and, in the ranking, poster paths that do not exist (`/poster1.jpg`), so its cards show grey tiles instead of posters.
   `scripts/fix-demo-ranking-posters.ts` repairs the posters but was never run against production.
   Three ways forward were put to the owner on 2026-11-29 and none is chosen yet: repair the posters only, replace the seed (`scripts/seed.ts`) with starter content from a clearly named house account, or remove the demo data and show an empty state.
   Running anything against production also waits on the owner (see "Blocked on the owner").
2. **The public changelog for v1.7.0 reads as internal notes.**
   It lists old commit subjects such as "Add Firestore cache health monitoring system (Week 1)", from before commit subjects were written as patch notes.
   The owner will correct it himself with release-kit; agents leave `CHANGELOG.md` alone.
   One line to drop from the next release's notes: "the tech list in the welcome message and banner names Turso instead of Firebase" (#106).
   Those two components were never shown on the site (and were removed afterwards), so no visitor saw a change; the commit should have been a `refactor`.
3. **Actor and director filters do not narrow a guest's collection.**
   `/api/custom-rows/[id]/content` applies them only from the collection stored in the database, which exists only for signed-in users; a guest's collection lives in the browser and the seven places that build the request send genres only.
   Checked on the live site on 2026-11-29: a guest collection saved with Tom Cruise (`withCastIds: [500]`) still lists every Action film.
   A director without an actor is also ignored for everyone, because the cascading fetch only starts when there are actor IDs.
   The fix is to send the IDs as query parameters from one shared request builder and let the route fall back to them; it touches the home rows, so it needs a signed-in check too, which agents cannot do (sign-in is by emailed link).
   Fixed on 2026-11-29 (#108): the wizard preview, saving the IDs at all, and reading the current director field.
4. **Code and dependency debt**, lowest priority:
    1. `@mui/material` sits alongside Tailwind and is a candidate for removal.
    2. Write-only state left after the lint cleanup (#107), for example `const [, setShowCreateList] = useState(false)` in `components/modals/ListSelectionModal.tsx` and `AdvancedFiltersModal.tsx`: the setters are still called but nothing reads the value.

Done on 2026-11-29: Firebase names and wording (#106), all 258 lint warnings (#107), CI and deploy on Node 24 (#105).

Finished plans, reviews and migration notes were moved to `docs/archive/` on 2026-11-29 (`docs/archive/README.md`); nothing there is current.

### Keys

The old `TODO.md` list of keys that need new values is closed except for one item:

- `TURSO_AUTH_TOKEN`: the Worker still uses the token that the retired Vercel copy also held, so it should be replaced.
  Agents can do it (the `turso` CLI on the owner's PC is signed in and can mint a token, which goes to the Worker with `pass-env pipe`), but the old tokens only stop working when they are invalidated, and that takes the site's database connection down until the new token is live, so it needs the owner's go-ahead.
- Closed: `TMDB_API_KEY` (replaced by the owner), `GEMINI_API_KEY` (set; `/api/health/ai` reports `ok`), `AUTH_SECRET` and `CRON_SECRET` (set on the Worker).
- No longer needed: `AUTH_GITHUB_SECRET` (sign-in is by emailed link only), `BREVO_API_KEY` and `RESEND_API_KEY` (email goes through the Worker's Cloudflare email binding, which has no key).

### Blocked on the owner

- **Running scripts against the production database.**
  A token for the `net-trailers` database, valid until 2026-12-06, is in the owner's pass store as `net-trailers/TURSO_AUTH_TOKEN`, and the address is `libsql://net-trailers-n8watkins.aws-us-east-2.turso.io`.
  A dry run of the poster repair with it was denied by a permission rule on 2026-11-29, so agents wait for the owner to say how production scripts should be run; the suggestion made was a `.env.pass` in the repo (names only) and plain `pass-env run -- npx tsx scripts/...`.
- **The choice for the community content** (problem 1).
- **Replacing the Turso token** (see "Keys").
- **Secret scanning** is off on this public repo; it is free to turn on in the repository settings.
- Three branches whose pull requests were closed without merging are still on GitHub: `feat/gemini-3.5-flash-lite` (#5), `chore/cloudflare-cutover` (#18), `feat/cloudflare-cutover` (#21).
  Delete them when they are no longer wanted.
- **A slimmer phone header.**
  The header is 108 pixels tall on phones and about 32 pages are spaced around it, so changing it is a sweeping layout change that needs the owner to approve a preview first.

### Next steps in order

1. Fix the community data once the owner has answered (problem 1).
2. Make actor and director filters work for guests and for a director alone (problem 3), if the owner wants it before the project is called final.
3. A last pass through the signed-out and signed-in flows at phone and desktop widths.
4. Let the Monday release train cut the release, then tell the portfolio session (`n8builds-bf`) that the project is final.
