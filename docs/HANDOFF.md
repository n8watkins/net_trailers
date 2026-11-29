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
- The three crons run on the Worker (`CRONS_ENABLED` is `"true"` in `wrangler.jsonc`); Vercel only redirects.
- Lint: 0 errors, 258 warnings, almost all `@typescript-eslint/no-explicit-any`.
- Checked in a real browser at 390 and 1440 pixels wide: no sideways scroll and no console errors on the home page, a title window, smart search, community, changelog and security pages.

### Open problems, highest first

1. **The community pages show placeholder demo data.**
   The only public ranking, the threads and the poll belong to `demo-seed-user`, with text such as "Seeded demo thread" and, in the ranking, poster paths that do not exist (`/poster1.jpg`), so its cards show grey tiles instead of posters.
   `scripts/fix-demo-ranking-posters.ts` repairs the posters but was never run against production; it needs the production Turso address and token, which agents do not have by name (see "Blocked on the owner").
   The better fix is to replace the seed (`scripts/seed.ts`) with content worth showing and run it once against production.
2. **The public changelog for v1.7.0 reads as internal notes.**
   It lists old commit subjects such as "Add Firestore cache health monitoring system (Week 1)", from before commit subjects were written as patch notes.
   release-kit generates the file, so the correction has to go through release-kit, not a hand edit; the owner decides how.
3. **Code and dependency debt**, lowest priority:
    1. Wording only: comments that still say Firebase or Firestore in `services/storageAdapter.ts`, `db/queries/*`, several API routes and hooks.
    2. Dead docs: 33 Markdown files at the root and 117 under `docs/`, most of them finished plans, reviews and migration notes (`TODO.md`, `MIGRATION_*.md`, `RANKING_*.md`, `docs/*CODE_REVIEW*.md`, `docs/current/current-priorities.md`).
       Move them to `docs/archive/` or delete them, keeping `README.md`, `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `DEPLOYMENT.md`, `RELEASING.md`, `CHANGELOG.md` and this file.
       `TODO.md` still holds the one list of keys that need new values; move that list before removing the file.
    3. The 258 lint warnings.
    4. `@mui/material` sits alongside Tailwind and is a candidate for removal.
    5. CI and the deploy build on Node 22 (supported until April 2027); the owner's other projects are on Node 24.

### Blocked on the owner

- **Regenerate the TMDB API key.**
  The key was public in `docs/archive/security/SECURITY_AUDIT.md` from 2025-11-09 until it was redacted on 2026-11-01, and git history still contains it.
  Whether it has been regenerated is not recorded anywhere an agent can check.
  Regenerate it at https://www.themoviedb.org/settings/api and set `TMDB_API_KEY` on the Worker (`DEPLOYMENT.md`, "Configuration").
- **A new `TURSO_AUTH_TOKEN`**, now that the Vercel copy is gone (`TODO.md`, "keys that need new values").
- **Production database access for agents**, if the owner wants agents to run one-off data fixes: a `.env.pass` naming the pass entries for `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
  Without it, problem 1 above waits for the owner.
- **Secret scanning** is off on this public repo; it is free to turn on in the repository settings.
- Three branches whose pull requests were closed without merging are still on GitHub: `feat/gemini-3.5-flash-lite` (#5), `chore/cloudflare-cutover` (#18), `feat/cloudflare-cutover` (#21).
  Delete them when they are no longer wanted.

### Next steps in order

1. Owner: regenerate the TMDB key and the Turso token.
2. Replace the demo community data (problem 1).
3. Decide how to correct the v1.7.0 changelog (problem 2).
4. Work through the debt list (problem 3).
