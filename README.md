<p align="center"><img src="public/nettrailers-logo.svg" alt="NetTrailers" height="52"></p>

# NetTrailers

**Full-Stack Movie & TV Show Discovery Platform with AI-Powered Search**

A streaming-style trailer browser and discovery platform built with modern web technologies, featuring user authentication, AI-powered smart search, custom collections, community rankings, personalized recommendations, and child safety controls.

Live at **https://net-trailers.n8builds.dev**.

## 🚀 Tech Stack

<div align="center">

| Frontend          | Backend                     | Database           | APIs             | Styling             | State Management | Monitoring              | Testing           |
| ----------------- | --------------------------- | ------------------ | ---------------- | ------------------- | ---------------- | ----------------------- | ----------------- |
| ▲ **Next.js 16**  | 🗄️ **Turso (libSQL)**       | 🌿 **Drizzle ORM** | 🎬 **TMDB**      | 🎨 **Tailwind CSS** | 🐻 **Zustand**   | 🛡️ **Sentry**           | 🧪 **Jest**       |
| **TS TypeScript** | 🔐 **Auth.js (magic link)** | 📧 **CF Email**    | 🤖 **Gemini AI** | 🎭 **Material-UI**  |                  | 📊 **GA4**              | 🧪 **RTL**        |
| ⚛️ **React 19**   | ☁️ **Cloudflare Workers**   |                    |                  | 🦸 **Heroicons**    |                  | ☁️ **CF Web Analytics** | 🎭 **Playwright** |

</div>

## ✨ Features

### 🔐 Authentication & User Management

- **Auth.js (NextAuth v5) Authentication**
    - Sign in with GitHub (optional, shown only when the OAuth App is configured); a verified GitHub email links to the account with that email
    - Passwordless email magic-link sign-in (delivered through Cloudflare Email Service), with a Cloudflare Turnstile check on the form
    - Database sessions with secure, cookie-based session management
    - Guest mode for demo access (no registration required)
    - Seamless user switching between authenticated and guest accounts
    - Public user profiles with customizable username, avatar, and bio
    - A public profile can show rankings, collections, liked titles, watch history, threads and polls; each section has a switch in settings, and the whole profile can be turned off

### 🎬 Content Discovery

- **Movies & TV Shows**
    - Browse trending, top-rated, and genre-specific content
    - Unified content type system supporting both movies and TV shows
    - Genre browsing with dynamic filtering
    - High-quality trailer playback with YouTube integration
    - "Surprise Me" random content discovery

- **Advanced Search**
    - Real-time search with 300ms debounce
    - Search suggestions dropdown with autocomplete
    - Advanced filters (genre, year, rating, content type, popularity, vote count)
    - Cast and crew filtering
    - URL synchronization for shareable search results
    - Minimum 2-character query with race condition prevention

- **Smart Search (AI-Powered)** 🤖
    - Natural language query understanding powered by Google Gemini (3.5 Flash-Lite, with 3.1 Flash-Lite as the backup)
    - Voice input with live transcription (Web Speech API)
    - Semantic concept recognition ("rainy day vibes", "mind-bending thrillers")
    - Auto-detection of media type preferences
    - Save AI search results as custom collections
    - Live result count preview
    - Live AI searches have a daily limit (10 per visitor and 300 for the whole site by default); the saved example moods work without it

### 📚 Content Management

- **Custom Collections** (up to 20 for authenticated users, 3 for guests)
    - **Three Collection Types**:
        - **Manual**: Hand-picked content with drag-and-drop reordering
        - **TMDB Genre-Based**: Auto-updating collections based on genre filters
        - **AI-Generated**: Created from natural language queries
    - Advanced filters (year range, rating, cast, director, popularity)
    - Collections with actor or director filters have their cached results refreshed weekly
    - Custom colors and emoji icons for personalization
    - Display as rows on home/movies/tv pages
    - Duplicate collections for variations

- **Default Lists**
    - Watchlist (primary collection)
    - Liked content with dedicated `/liked` page
    - Hidden content with `/hidden` page management

- **Collection Sharing**
    - Generate unique shareable links with public view pages
    - Open Graph meta tags for rich social media previews
    - View analytics (view count, timestamp)
    - Revocable share links (toggle active/inactive)
    - Manage all share links in one interface
    - **Link-only sharing**: Collections are private by default and shared with an explicit link
    - A collection also appears on your public profile when that section is switched on in settings
    - No public collection browsing or discovery

### 🏆 Rankings & Community

- **Create Rankings**
    - Drag-and-drop ranking creation with custom scores
    - Support for movies, TV shows, or mixed content
    - Public or private visibility controls
    - Custom titles, descriptions, and cover images
    - Edit existing rankings anytime
    - **Note**: Rankings support public/private visibility; collections are shared by link or through the public profile

- **Community Page** (`/community`)
    - Browse public rankings from all users
    - Sort by recent, popular, most-liked, most-viewed
    - Filter by media type
    - Search rankings by title/description
    - Tabbed interface: Rankings, Discussions, Polls

- **Engagement Features**
    - Like rankings (one per user)
    - View count tracking
    - Threaded comment system with nested replies
    - Comment likes and engagement
    - Delete comments (owner or ranking author)
    - Public profile pages (`/users/[userId]`) showing the sections the owner left switched on

### 💬 Forum & Discussion System

- **Discussion Threads**
    - Create threads with rich text and image uploads
    - Categorized discussions (General, Movies, TV Shows, Recommendations, Rankings, Announcements)
    - Reply to threads with nested conversation support
    - Thread author can delete any replies for moderation
    - Like/unlike threads and replies
    - View counts and engagement metrics
- Detail pages at `/community/thread/[id]`

- **Polls & Voting**
    - Create polls with multiple choice options (2-10 options)
    - Single or multiple-choice voting modes
    - Optional expiration dates for time-limited polls
    - Real-time vote counting with percentages
    - Visual progress bars showing vote distribution
    - One vote per user per poll (tracked in Turso)
    - Vote tracking prevents duplicate votes
    - Detail pages at `/community/polls/[id]`

- **Image Upload Support**
    - Upload images to threads and forum posts
    - Images are stored in a Cloudflare R2 bucket (uploads scoped per user; JPEG, PNG, WebP, GIF and AVIF up to 5 MB)
    - Image preview and optimization
    - Automatic image resizing for performance

- **Moderation & Safety**
    - Thread owners can delete replies
    - Signed-in users can report a thread, a reply or a poll with the flag button
    - Admins review reports in the admin portal and can dismiss a report or remove the reported content
    - Authentication required for all forum features
    - Server-side ownership checks on all mutations (session-derived user id)

- **Search & Discovery**
    - Global search across threads and polls
    - Filter by category and media type
    - Sort by recent, popular, most replied, most voted
    - Pagination for better performance

### 👶 Child Safety Mode

- **Content Filtering**
    - MPAA ratings for movies (G, PG, PG-13, R, NC-17)
    - TV ratings (TV-Y, TV-Y7, TV-G, TV-PG, TV-14, TV-MA)
    - Configurable rating threshold in settings
    - Server-side filtering across all API routes
    - Cache invalidation when mode changes

- **PIN Protection**
    - Numeric PIN of 4 to 6 digits
    - Only a bcrypt hash is stored
    - Session-based verification
    - PIN setup/change/remove in settings
    - Visual "PIN Protected" badge
    - Required to disable child safety mode
    - Guest users cannot set PINs

### 🎯 Personalization & Recommendations

- **Interaction Tracking** (10 types)
    - View modal, add/remove from watchlist, like/unlike
    - Play trailer, hide/unhide content, search, voice search
    - 90-day data retention with auto-cleanup

- **Weighted Scoring**
    - Each interaction type has a weight (see `INTERACTION_WEIGHTS` in `types/interactions.ts`)

- **"For you" picks** (`/recommendations`)
    - Pick at least 3 titles you love
    - TMDB finds similar titles, then Gemini ranks them and writes a one-line reason for each
    - The ranking is cached for a day per set of picks
    - If the AI is unavailable or the daily limit is used up, the TMDB picks are shown without reasons
    - Opt-out via privacy controls

### 🔔 Notification System

- **In-App Notifications**
    - Bell icon in header with unread badge
    - Dropdown panel with recent notifications
    - Polls `/api/notifications` every 2 minutes, backing off to 10 while nothing changes, and not at all while the tab is hidden

- **Notification Types**
    - Collection updates (new titles found by the weekly refresh)
    - Trending updates (the weekly trending digest)
    - System announcements
    - Collection shares
    - Ranking comments and likes, and forum replies and likes, created in the app when it happens

- **Features**
    - Mark as read (individual or bulk)
    - Auto-dismiss after 30 days
    - Click actions (navigate to content/collection)
    - In-app only: the site sends no notification emails

### 👤 User Experience

- **Interface & Design**
    - Responsive design for all devices (mobile, tablet, desktop)
    - Streaming-style UI/UX with smooth animations and cinematic styling
    - Consistent atmospheric hero sections across major pages with theme-specific gradients:
        - Notifications (red/rose), Ratings (purple/violet), Rankings (red)
        - Collections (blue/cyan), Settings (gray/slate), Security (green), Changelog (blue)
    - Glowing icons with drop-shadow effects and animated gradient backgrounds
    - Backdrop blur effects and rounded-2xl design language throughout
    - Keyboard shortcuts for power users (press `?` to view)
    - Dark mode optimized interface
    - Lazy-loaded content rows for optimal performance

- **Smart Features**
    - Interactive tutorial for new users
    - Comprehensive error handling with user-friendly messages
    - Toast notification system (6 types: success, error, watchlist operations, content visibility)
    - Watch history tracking
    - Analytics integration (GA4 with consent, Cloudflare Web Analytics)

#### 🔐 Admin Portal

- **Admin Dashboard** (`/admin`), open only to the accounts listed in `ADMIN_EMAILS`
    - Overview of accounts, signups, activity and system health
    - `/admin/accounts` and `/admin/users` - user management with filtering, search and CSV export
    - `/admin/signups` - signup timeline
    - `/admin/activity` - activity analytics
    - `/admin/content` - content tables
    - `/admin/jobs` - run and review the scheduled jobs
    - `/admin/system` - system configuration and health
    - `/admin/email` - **Email Composer**, history and usage

- **Email System** (Cloudflare Email Service, behind one capped email gate)
    - **Announcement Emails** - Send plain text announcements with subject and message
    - **Custom HTML Emails** - Rich text editor with TipTap for formatted content
    - **User Filtering** - Send to chosen groups of users
    - **Email Preview** - Preview emails before sending with live rendering
    - **Limits** - 100 emails per hour per admin and 3 per day per recipient, plus the site-wide daily and monthly caps (`lib/email/gate.ts`), all counted in the database
    - **XSS Protection** - `sanitize-html` sanitization on all custom HTML content
    - **HTTPS-Only Links** - Security enforced on all email links
    - **Unsubscribe links** - Automatic unsubscribe token generation
    - **Email History** - Track sent emails with counts and metadata (PII minimized)

- **Security**
    - Server-side check of the Auth.js session on every admin page and API route
    - Admin identified by sign-in email (`ADMIN_EMAILS`, server-side only, not exposed to client)
    - Durable rate limits in the database (`lib/durableLimit.ts`)
    - Input validation and sanitization
    - CSRF protection on every state-changing API request
    - Admin actions are written to an audit log

## 🛠 Developer Features

- **Code Quality**
    - TypeScript 5.9 for type safety across the entire codebase
    - ESLint 9 with automatic fixes on commit (lint-staged + Husky)
    - Prettier 3 for consistent code formatting
    - Jest 30 unit tests with React Testing Library 16, and Playwright end-to-end tests (`e2e/`)
    - Test coverage reporting

- **Architecture**
    - **Focused Zustand stores** (one per concern, in `stores/`), with `createUserStore.ts` as the shared factory for the signed-in and guest user stores
    - Next.js 16 with React 19 and App Router patterns
    - Turso (libSQL/SQLite) via Drizzle ORM, accessed server-side through API routes
    - About 100 API route handlers under `app/api/`, organized by feature
    - Sentry error monitoring (client & server-side)
    - Google Analytics 4 integration behind a consent banner
    - Cloudflare Web Analytics for page views and Core Web Vitals
    - Bundle analyzer for optimization

## 🎯 Live Demo

[🚀 **Try NetTrailers Live**](https://net-trailers.n8builds.dev)

_Experience all features or continue as guest to explore the platform_

## 🛠 Installation & Setup

### Prerequisites

- Node.js 24 (what CI and the deploy use; Next.js 16 needs at least 20.9)
- npm (project migrated from pnpm to npm)
- Turso database (free tier available)
- Nothing for email: it goes through the Worker's Cloudflare Email Service binding (no key)
- TMDB API key (free from themoviedb.org)
- Google Gemini API key (free from ai.google.dev)

### Setup Steps

1. **Clone the repository**

    ```bash
    git clone https://github.com/n8watkins/net_trailers.git
    cd net_trailers
    ```

2. **Install dependencies**

    ```bash
    npm install
    ```

3. **Environment Variables**

    Create a `.env.local` file in the root directory with the following variables:

    ```env
    # Turso (libSQL) database (Required)
    # Create a database with the Turso CLI: `turso db create nettrailer`
    # Then: `turso db show --url nettrailer` and `turso db tokens create nettrailer`
    TURSO_DATABASE_URL=libsql://your-database.turso.io
    TURSO_AUTH_TOKEN=your_turso_auth_token

    # Auth.js (Required): generate with `npx auth secret` (or `openssl rand -base64 32`)
    AUTH_SECRET=your_auth_secret

    # TMDB API (Required): https://www.themoviedb.org/settings/api
    TMDB_API_KEY=your_tmdb_api_key

    # Google Gemini (needed for smart search and the other AI features): https://ai.google.dev/
    GEMINI_API_KEY=your_gemini_api_key

    # Admin accounts: sign-in emails, comma-separated (server-side only)
    ADMIN_EMAILS=you@example.com

    # Secret for the /api/cron/* routes
    CRON_SECRET=your_random_secret_string
    ```

    `.env.example` lists every variable the code reads, grouped as required, optional features (GitHub sign-in, Turnstile, Sentry, analytics, email sender), optional limits with their defaults, and test-only values.
    Email needs no key: the deployed Worker sends through its Cloudflare Email Service binding, and locally nothing is sent.

4. **Database & Auth Setup**

    a. **Create a Turso database** and apply the schema:

    ```bash
    # Create the database and grab its URL + auth token
    turso db create nettrailer
    turso db show --url nettrailer        # → TURSO_DATABASE_URL
    turso db tokens create nettrailer     # → TURSO_AUTH_TOKEN

    # Apply the Drizzle schema (migrations live in db/migrations)
    npm run db:migrate                    # or `npm run db:push` for quick dev sync
    ```

    Inspect the database any time with `npm run db:studio`.

    b. **Sign-in:** by emailed link (Auth.js email provider), plus optional GitHub sign-in when `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` are set (OAuth App callback `/api/auth/callback/github`). Locally there is
    no email binding, so run with `APP_ENV=test` and a `file:` database to have
    sign-in links written to `E2E_MAGIC_LINK_DIR` instead (see `playwright.config.ts`).

    c. **Email:** nothing to set up locally. The deployed Worker sends every email
    through Cloudflare Email Service from `net-trailers@n8builds.dev` (DEPLOYMENT.md).

    > All data access is server-mediated through Next.js API routes with
    > server-side ownership checks; the browser never talks to Turso.

5. **Admin Portal Setup** (Required for admin access)

    a. **Set your admin email**:
    - Add your sign-in email to `.env.local` as `ADMIN_EMAILS`
      (server-side only, not exposed to the client)
    - When you sign in with that address, the session is granted
      `session.user.isAdmin` and `/admin` becomes accessible

    b. **Access the admin dashboard**:
    - Start the dev server: `npm run dev`
    - Sign in with your admin email
    - Navigate to `/admin` in your browser
    - You should see the admin dashboard with statistics

    **Admin Features**:
    - Account management
    - User activity tracking
    - Signup timeline and statistics
    - Running and reviewing the scheduled jobs

6. **Cron jobs** (optional locally)

    The deployed Worker runs two Cron Triggers (`worker/crons.ts`, `wrangler.jsonc`), each calling its `/api/cron/*` route with `CRON_SECRET`: trending on Monday and the collection cache on Sunday, both at 02:00 UTC.
    They can also be run from the admin dashboard; DEPLOYMENT.md shows how to try them locally.

7. **Run the development server**

    ```bash
    npm run dev
    ```

    The server will start on port 3000 by default

8. **Open your browser**

    Navigate to [http://localhost:3000](http://localhost:3000)

## 🔧 Available Scripts

### Development

```bash
npm run dev           # Start development server (safe start with port checking)
npm run dev:next      # Start Next.js dev server with polling (for WSL/Docker)
npm run dev:turbo     # Start with the --turbo flag and polling
```

### Build & Production

```bash
npm run build         # Next.js production build
npm run start         # Start the Next.js production server
npm run build:worker  # Build the Cloudflare Worker with OpenNext
npm run preview       # Build and run the Worker locally (http://localhost:8787)
npm run deploy        # Build and deploy the Worker (see DEPLOYMENT.md)
npm run analyze       # Analyze bundle size
```

### Code Quality

```bash
npm run lint          # Run ESLint
npm run lint:fix      # Fix ESLint issues automatically
npm run type-check    # Run TypeScript type checking (no emit)
```

### Testing

```bash
npm test              # Run Jest tests
npm run test:watch    # Run tests in watch mode
npm run test:coverage # Run tests with coverage report
npm run test:ci       # Run tests in CI mode (for GitHub Actions)
npm run test:e2e      # Run the Playwright end-to-end tests (e2e/)
```

See the `scripts` in `package.json` for the full list.

### Database (Drizzle + Turso)

```bash
npm run db:generate   # Generate a migration from db/schema.ts
npm run db:migrate    # Apply migrations to Turso
npm run db:push       # Push schema directly to Turso (dev)
npm run db:seed       # Add the starter community content (rankings, threads, polls)
npm run db:studio     # Open Drizzle Studio to inspect the database
```

### Git Hooks

```bash
npm run prepare       # Install Husky git hooks
```

> **Note**: The project uses lint-staged with Husky to automatically lint and format code on commit.

## 🏗 Project Structure

```
net_trailers/
├── app/             # Next.js App Router: pages and the /api route handlers
│   ├── api/         # Route handlers, one folder per feature
│   ├── admin/       # Admin portal
│   ├── community/   # Rankings, threads and polls
│   ├── collections/ # Collection pages
│   ├── users/       # Public profiles
│   └── ...          # search, smartsearch, settings, recommendations, and more
├── components/      # React components, one folder per area
├── stores/          # Zustand stores (createUserStore.ts is the shared factory)
├── hooks/           # Custom React hooks
├── lib/             # Server and shared helpers: auth, email, AI quota, jobs, uploads
├── utils/           # Utility functions (TMDB access, filters, sanitization)
├── services/        # Storage adapters and user-data services
├── types/           # TypeScript type definitions
├── constants/       # Static content such as the unified genres and the About text
├── config/          # Shared constants
├── contexts/        # React contexts
├── schemas/         # Validation schemas
├── db/              # Turso + Drizzle: schema.ts, migrations/, queries/
├── worker/          # Cloudflare Worker entry, crons, edge cache, uploads
├── styles/          # Global styles
├── public/          # Static assets
├── scripts/         # Development, seed and deploy-check scripts
├── __tests__/       # Jest tests
├── e2e/             # Playwright end-to-end tests
├── docs/            # HANDOFF.md, security notes, reference and archive
├── auth.ts          # Auth.js configuration
├── proxy.ts         # Request proxy: CSRF, body limits, CSP, cron secret
├── typings.ts       # Content, Movie and TVShow types, type guards and helpers
├── wrangler.jsonc   # Cloudflare Worker config (bindings, crons, domain)
├── open-next.config.ts  # OpenNext adapter config
├── next.config.js   # Next.js config and security headers
├── drizzle.config.ts    # drizzle-kit config
├── playwright.config.ts # Playwright config
├── jest.config.js   # Jest config
├── tailwind.config.js   # Tailwind config
└── tsconfig.json    # TypeScript config
```

## 🔑 Key Technical Implementations

### State Management Architecture

The app uses **focused Zustand stores**, one per concern (see `stores/`):

- **Store Factory Pattern**: `createUserStore.ts` - Shared factory for auth and guest stores
- **Storage Adapters**:
    - `ApiStorageAdapter` - Persists authenticated user data to Turso via `/api/user/preferences`
    - `LocalStorageAdapter` - Browser localStorage for guest users
- **Direct store access**: Components use Zustand hooks (`useAppStore()`, `useSessionStore()`, etc.)
- **No provider wrapper**: Zustand works without root provider components
- **Type-safe selectors**: Optimized performance with granular subscriptions
- **Optimistic updates**: Updates with rollback on failure

### Content Type System

Unified type system for movies and TV shows using discriminated unions:

```typescript
// Base interface with shared properties
interface BaseContent { ... }

// Discriminated unions with media_type
interface Movie extends BaseContent { media_type: 'movie', title, release_date }
interface TVShow extends BaseContent { media_type: 'tv', name, first_air_date }

type Content = Movie | TVShow

// Type guards for runtime checking
isMovie(content): content is Movie
isTVShow(content): content is TVShow

// Utility functions for consistent access
getTitle(content)    // Works for both movies and TV shows
getYear(content)
getContentType(content)
getRating(content)
getReleaseDate(content)
```

### Authentication & User Data Isolation

- **Critical**: User ID validation before all state updates prevents data mixing
- **Storage**: Turso (via API routes) for authenticated users, localStorage for guests
- **Session persistence**: Auth.js session cookie (validated server-side) maintains auth state across refreshes
- **User isolation**: API routes derive the user id from the session (`withAuth` / `currentUserId()`), never from the request body
- **Auto-save**: `useSessionData` validates user ID match before persisting
- **Race condition prevention**: Stores cleared when switching users

### Database (Turso + Drizzle)

All data lives in **Turso (libSQL/SQLite)**, accessed through **Drizzle ORM**. The
schema is defined in `db/schema.ts`, typed queries in `db/queries/*`, and the client
in `db/index.ts`. The browser never talks to Turso directly - every read/write goes
through a Next.js API route with server-side ownership checks (the session-derived
user id).

The tables are listed in `db/schema.ts`: the Auth.js adapter tables, user preferences and profiles, interactions and notifications, rankings, forum threads and polls, shares, activity, email and signup logs, and the durable counters behind the rate limits and the AI quota.

- Nested arrays/objects (`Content[]`, `rankedItems`, poll `options`, `advancedFilters`)
  are stored as JSON text columns; timestamps are epoch-ms integers.
- Interactions are retained ~90 days; notifications auto-dismiss after 30 days.
- Migrations are managed with drizzle-kit (`npm run db:generate` →
  `npm run db:migrate`); inspect the database with `npm run db:studio`.

### API Architecture

- **About 100 API routes** organized by feature
- **Internal routes** proxy TMDB API calls (API key hidden server-side)
- **TMDB API v3**: Uses query parameter authentication (`?api_key=...`)
- **Error handling** via `utils/errorHandler.ts` with user-friendly messages
- **Rate limiting**: Respects TMDB's 40 requests/second limit; the app's own limits are durable counters in Turso (`lib/durableLimit.ts`)
- **Input sanitization**: XSS protection on all Gemini AI routes
- **Caching**: Client-side cache store, revalidated server-side fetches and a Workers edge cache for public pages

### AI Integration (Google Gemini)

Requests go through `lib/geminiRouter.ts`: Gemini 3.5 Flash-Lite first, with 3.1 Flash-Lite as the backup.
Each live AI call spends from a daily quota (10 per visitor and 300 site-wide by default, `lib/aiQuota.ts`).
See `docs/gemini-api-usage.md` for the routes and what each one sends.

**Smart Search Flow**:

1. User enters natural language query ("movies like Inception with time travel")
2. Query sent to `/api/gemini/analyze` with a semantic prompt
3. Gemini extracts genres, concepts, the media type and cast or crew if mentioned
4. Results fetched from TMDB Discover with the extracted parameters
5. A live preview shows the result count as the user types
6. User can save results as a collection

**Other AI features**: collection name suggestions, ranking content, and the "For you" picks.

### Scheduled jobs

The Worker runs two Cron Triggers at 02:00 UTC (`wrangler.jsonc`, `worker/crons.ts`), each calling its `/api/cron/*` route with `CRON_SECRET`:

- Monday: `/api/cron/update-trending`, the weekly trending digest (in-app notifications for people who turned trending updates on; no email)
- Sunday: `/api/cron/refresh-collection-cache`, which refreshes the cached results of collections with actor or director filters and notifies owners about new titles

## 🧪 Testing

The project has Jest and React Testing Library unit tests, and Playwright end-to-end tests.
CI runs both.

### Test Coverage

- **Components**: UI component tests with user interaction simulation
- **Hooks**: Custom hook tests with mock providers
- **Stores**: Zustand store tests with state management validation
- **API Routes**: API endpoint tests
- **End-to-end**: Playwright specs in `e2e/` drive a real browser against a local server and a local `file:` database

### Running Tests

```bash
npm test              # Run all tests
npm run test:watch    # Watch mode for development
npm run test:coverage # Generate coverage report
npm run test:ci       # CI mode (used in GitHub Actions)
npm run test:e2e      # Playwright end-to-end tests (see playwright.config.ts)
```

### Test Configuration

- **Environment**: jsdom for browser simulation
- **Setup files**: Automatic React Testing Library configuration
- **Mocking**: TMDB API responses, Turso/Drizzle queries (`db/queries/*` or in-memory libSQL), Gemini AI
- **End-to-end**: TMDB answers come from recorded fixtures, and sign-in links are written to disk instead of emailed (`scripts/e2e-db.mjs`, `lib/e2eTmdbFixtures.ts`)
- **Coverage thresholds**: Configured in `jest.config.js`

## 📊 Monitoring & Analytics

### Sentry Error Monitoring

- **Client-side**: Configured via `instrumentation-client.ts`
- **Server-side**: Configured via `instrumentation.ts` (Next.js 15+ standard)
- **Features**:
    - Automatic error capture and stack traces
    - A small sample of page-load traces
    - Breadcrumb tracking
    - Privacy protection (PII filtering)
    - Ignores common browser errors

### Google Analytics 4

- **Integration**: the n8builds.dev GA4 property, loaded by the consent bootstrap in `lib/consent.ts` (the same rules as n8builds.dev)
- **Events tracked**: GA4's default page views and enhanced measurement; the app sends no custom events
- **Consent**: visitors in European and Quebec time zones are asked first; Global Privacy Control counts as a decline; "Cookie settings" in the footer changes the choice, which is the shared `n8-consent` cookie on `.n8builds.dev`

### Cloudflare Web Analytics

- **Page views and Core Web Vitals** without cookies or a visitor identifier
- **Integration**: `components/utility/WebAnalytics.tsx`, active when `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` is set at build time

## 🎨 Toast Notification System

Unified notification system with 6 toast types:

- ✅ **Success** - Green checkmark for successful operations
- ❌ **Error** - Red X mark for error messages (auto-integrated with ErrorHandler)
- ➕ **Watchlist Add** - Blue plus icon
- ➖ **Watchlist Remove** - Orange minus icon
- 👁️‍🗨️ **Content Hidden** - Red eye-slash
- 👁️ **Content Shown** - Green eye

**Usage**:

```typescript
const { showSuccess, showError, showWatchlistAdd } = useToast()
showSuccess('Operation completed', 'Optional description')
```

**Components**: Toast.tsx (5s auto-dismiss), ToastContainer.tsx (positioning), ToastManager.tsx (state bridge), useToast.ts (hook API)

## 🚀 Performance Optimizations

- **Lazy Loading**: Content rows and images load on demand (Intersection Observer)
- **Image Optimization**: Next.js Image component with TMDB CDN
- **Code Splitting**: Dynamic imports for modals and heavy components
- **Caching Strategy**:
    - Client-side cache for API responses (`stores/cacheStore.ts`)
    - The "For you" ranking is cached for a day
- **Bundle Analysis**: `npm run analyze` to inspect bundle size
- **React 19 Features**: Automatic batching, concurrent rendering
- **Debounced Search**: 300ms debounce prevents excessive API calls
- **Zustand Granular Selectors**: Minimal re-renders

## 🌐 Deployment

NetTrailers runs as a Cloudflare Worker built with the OpenNext adapter: `npm run deploy` builds and deploys it, and `npm run preview` runs the Worker locally.
Pushes to `main` deploy through GitHub Actions.
Bindings, secrets, crons, the email setup, rollback and the owner's checklist are in [DEPLOYMENT.md](DEPLOYMENT.md).

### Security

See [SECURITY.md](SECURITY.md) for what is protected and where, or the `/security` page on the site.

**Key Security Features:**

- **Authentication**: Auth.js (NextAuth v5) database sessions, validated server-side via the session cookie (no bearer tokens)
- **CSRF Protection**: Global CSRF protection on all state-changing API requests (POST/PUT/DELETE/PATCH)
- **Input Sanitization**: `sanitize-html` (admin emails) and `utils/inputSanitization.ts` (Gemini routes), control character removal, length validation
- **Rate Limiting**: Daily AI quota per visitor and site-wide; email caps; sign-in email limits; all durable counters in the database
- **Data Protection**: Server-side ownership checks on every API route (session-derived user id), user data isolation
- **Child Safety**: PIN-protected content filtering (bcrypt-hashed PIN)
- **API Security**: Timing-safe secret comparison, request size limits (counted as the body is read)

**Security Headers** (configured in `next.config.js` and `proxy.ts`):

- X-Frame-Options: DENY
- X-Content-Type-Options: nosniff
- Referrer-Policy: strict-origin-when-cross-origin
- X-XSS-Protection: 1; mode=block
- Permissions-Policy (camera, microphone, geolocation)
- Content-Security-Policy (a fresh script nonce per request, set by `proxy.ts`)
- Strict-Transport-Security (HSTS)

### Pre-deployment Checklist

See DEPLOYMENT.md. In short:

- [ ] Set the Worker secrets (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `TMDB_API_KEY`, `GEMINI_API_KEY`, `CRON_SECRET`, `TURNSTILE_SECRET_KEY`)
- [ ] Create the Turso database and apply migrations (`npm run db:migrate`)
- [ ] Add the production host to the Turnstile widget's hostnames
- [ ] Email: the `send_email` binding in `wrangler.jsonc` (domain onboarded for Cloudflare Email Service)
- [ ] Set `ADMIN_EMAILS` in `wrangler.jsonc` for admin access
- [ ] Create the R2 buckets named in `wrangler.jsonc` (image uploads and the Next.js cache)
- [ ] Set the build-time `NEXT_PUBLIC_*` values in the deploy workflow (Sentry, GA4, Web Analytics, Turnstile)
- [ ] Test guest mode and smart search against the deployed site

## 🔮 Future Enhancements

Ideas not built yet:

- [ ] PWA implementation (offline support)
- [ ] Analytics dashboard (user-facing)
- [ ] Advanced search facets and sorting
- [ ] Content reviews (user-written reviews and ratings)
- [ ] Multi-language support (i18n)
- [ ] Dark/light mode toggle
- [ ] Export rankings as images (social media sharing)
- [ ] Mobile app (React Native)

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes with a Conventional Commit message (`git commit -m 'feat(scope): what users can now do'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

See [CONTRIBUTING.md](CONTRIBUTING.md) and [RELEASING.md](RELEASING.md) for the details.

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [TMDB](https://www.themoviedb.org/) for the comprehensive movie database API
- [Google Gemini AI](https://ai.google.dev/) for natural language processing
- [Turso](https://turso.tech/) and [Drizzle ORM](https://orm.drizzle.team/) for the database layer
- [Auth.js](https://authjs.dev/) for authentication
- [Next.js](https://nextjs.org/) for the React framework
- [Tailwind CSS](https://tailwindcss.com/) for utility-first styling
- [Zustand](https://github.com/pmndrs/zustand) for state management

---

<div align="center">

**Built with ❤️ using modern web technologies**

[🔗 n8builds](https://n8builds.dev) • [💻 Source](https://github.com/n8watkins/net_trailers)

</div>
