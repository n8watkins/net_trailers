# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Start with `docs/HANDOFF.md`**: it has the current status, open problems, owner blockers and next steps.

## Development Commands

```bash
npm run dev          # Start development server (runs on port 3000 by default)
npm run build        # Next.js production build
npm run start        # Start the Next.js production server
npm run build:worker # Build the Cloudflare Worker (OpenNext)
npm run preview      # Build and run the Worker locally
npm run deploy       # Build and deploy the Worker (see DEPLOYMENT.md)
npm run lint         # Run ESLint
npm run lint:fix     # Fix ESLint issues automatically
npm run type-check   # Run TypeScript type checking without emitting files
npm test             # Run Jest tests
npm run test:watch   # Run tests in watch mode
npm run test:coverage # Run tests with coverage report
npm run test:ci      # Run tests in CI mode (no watch, with coverage)
npm run test:e2e     # Run the Playwright end-to-end tests (e2e/)
npm run db:generate  # Generate a Drizzle migration from db/schema.ts
npm run db:migrate   # Apply migrations to Turso
npm run db:push      # Push schema directly to Turso (dev)
npm run db:studio    # Open Drizzle Studio to inspect the database
```

See the `scripts` in `package.json` for the full list.

## Architecture Overview

### State Management Architecture (Zustand)

The app uses **Zustand** with focused stores, one per concern (see `stores/`; `createUserStore.ts` is the shared factory, not a store):

- **Direct store usage**: Components use Zustand hooks directly (e.g., `useAppStore()`, `useSessionStore()`)
- **No provider wrapper**: Zustand stores work without a root provider component
- **Type-safe selectors**: Use store selectors for optimal performance and type safety
- **Storage adapters**: ApiStorageAdapter (auth users → Turso via `/api/user/preferences`) and LocalStorageAdapter (guests)
- **Store factory pattern**: createUserStore.ts for shared auth/guest store logic

**Zustand Stores** (19; `stores/` is the authority):

**Core App Stores**:

- `stores/appStore.ts` - App-wide state (loading indicators, global UI)
- `stores/sessionStore.ts` - Session management and user switching
- `stores/cacheStore.ts` - Content caching for improved performance

**User Data Stores**:

- `stores/authStore.ts` - Authenticated user data synced to Turso (via API routes)
- `stores/guestStore.ts` - Guest user data with localStorage persistence
- `stores/profileStore.ts` - User profile data and public profiles
- `stores/watchHistoryStore.ts` - Watch history tracking

**UI & Feature Stores**:

- `stores/uiStore.ts` - UI preferences and settings
- `stores/modalStore.ts` - Content modal state and video player
- `stores/toastStore.ts` - Toast notification queue
- `stores/loadingStore.ts` - Loading states across app
- `stores/notificationStore.ts` - In-app notifications (kept fresh by polling)
- `stores/aiQuotaStore.ts` - The visitor's remaining live AI searches today
- `stores/debugOperationsStore.ts` - Mutual exclusion for debug seed and clear operations

**Search & Discovery Stores**:

- `stores/searchStore.ts` - Search state and filters
- `stores/smartSearchStore.ts` - AI search state and conversation

**Safety & Community Stores**:

- `stores/childSafetyStore.ts` - Child safety PIN and settings
- `stores/rankingStore.ts` - Rankings, comments, and likes
- `stores/forumStore.ts` - Forum threads, polls, and community discussions

**Type Definitions**:

- `types/shared.ts` - Shared type definitions (UserPreferences, UserSession, SessionType, etc.)
- `types/collections.ts` - Collection types (CollectionType, UserList, AdvancedFilters, COLLECTION_CONSTRAINTS)
    - **Note**: `genres` field uses `string[]` (unified genre IDs) not `number[]` (TMDB IDs)
- `types/rankings.ts` - Ranking and comment types
- `types/forum.ts` - Forum types (Thread, ThreadReply, Poll, PollVote, ForumCategory, etc.)

### Content Type System

The app handles both movies and TV shows through a unified type system:

- **Base interface**: `BaseContent` for shared properties
- **Discriminated unions**: `Movie` and `TVShow` interfaces with `media_type` discriminator
- **Type guards**: `isMovie()` and `isTVShow()` for runtime type checking
- **Utility functions**: `getTitle()`, `getYear()`, `getContentType()`, `getRating()`, `getReleaseDate()`, `getRuntime()` for consistent property access across content types

### API Architecture

- **About 100 API route handlers** under `app/api/` (`/api/movies/*`, `/api/search`, `/api/gemini/*`, etc.); the TMDB ones proxy TMDB API calls
- **TMDB integration** via query parameter authentication (`?api_key=...`) - TMDB API v3 requirement
- **Gemini AI integration** through `lib/geminiRouter.ts` (3.5 Flash-Lite, 3.1 Flash-Lite as the backup) with a daily quota (`lib/aiQuota.ts`); see `docs/gemini-api-usage.md`
- **Comprehensive error handling** via `utils/errorHandler.ts` with user-friendly messages
- **Input sanitization** via `utils/inputSanitization.ts` on all Gemini API routes (XSS protection)
- **Rate limiting**: Respects TMDB's 40 requests/second limit; the app's own limits are durable counters in Turso (`lib/durableLimit.ts`), not in memory

**Key API Routes**:

**Content Discovery**:

- `/api/search` - Multi-source search
- `/api/discover` - TMDB discover with filters
- `/api/random-content` - Surprise me feature
- `/api/movies/trending`, `/api/movies/top-rated`
- `/api/tv/trending`, `/api/tv/top-rated`
- `/api/genres/[type]/[id]` - Genre details

**AI & Smart Features**:

- `/api/gemini/analyze` - Semantic query analysis
- `/api/smart-suggestions` - AI collection suggestions
- `/api/smart-suggestions/preview` - Live preview of results
- `/api/ai-suggestions` - Collection name suggestions
- `/api/generate-collection-name` - Generate a collection name
- `/api/generate-ranking-content` - Generate ranking text
- `/api/recommendations/for-you` - "For you" picks (`lib/forYou.ts`)

**Collections & Recommendations**:

- `/api/collections/duplicate` - Duplicate collection
- `/api/custom-rows/[id]/content` - Fetch row content
- `/api/recommendations/personalized` - Personalized recommendations
- `/api/recommendations/similar/[id]` - Similar content

**Sharing & Social**:

- `/api/shares/create` - Create share link
- `/api/shares/[shareId]` - Get shared content
- `/api/public-profile/[userId]` - Public profile data

**Moderation** (content reports):

- `/api/reports` - A signed-in user reports a thread, reply or poll (`db/queries/contentReports.ts`)
- `/api/admin/reports/[id]/dismiss` - Admin marks a report reviewed and leaves the content as it is
- `/api/admin/reports/[id]/remove` - Admin deletes the reported item and closes every open report on it (fresh sign-in needed)

**Cron Jobs** (weekly, 02:00 UTC, run by the Worker's Cron Triggers):

- `/api/cron/update-trending` - Trending digest, in-app notifications only (Monday)
- `/api/cron/refresh-collection-cache` - Collection cache refresh (Sunday)

**Admin Email System**:

- `/api/admin/email/send` - Send announcement or custom HTML emails
- `/api/admin/email/preview` - Preview email before sending
- `/api/admin/email/history` - Get email sending history
- `/api/admin/users/filtered` - Get filtered user list for email targeting
- `/api/admin/check` - Server-side admin verification endpoint

### Authentication & User Data System

- **Auth.js (NextAuth v5)** with the email magic-link provider, plus GitHub as an optional provider
  that is registered only when `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` are set
  (`auth.ts`, `lib/authConfig.ts`, `@auth/drizzle-adapter`, database sessions). Cloudflare Turnstile
  guards the sign-in form (`lib/turnstile.ts`). Cookie-based sessions - no bearer tokens.
- **Guest mode** for demo access without authentication
- **Data Storage**:
    - Authenticated users: **Turso (libSQL/SQLite) via Drizzle** - all access is
      server-mediated through API routes (the client cannot talk to Turso directly)
    - Guest users: Browser localStorage at `nettrailer_guest_data_{guestId}`
    - Session persistence: Auth.js session cookie (validated server-side)
- **User Isolation**: API routes derive the user id from the session (`withAuth` /
  `currentUserId()`), never from the request body - a user only ever reads/writes their own rows
- **Admin**: identified by sign-in email via `ADMIN_EMAILS` (`lib/admin.ts`, `session.user.isAdmin`)
- **Public Profiles**: `/users/[userId]` routes show public profiles; the owner chooses which sections show (rankings, collections, liked titles, watch history, threads, polls; see `types/profile.ts`, `lib/publicProfile.ts`). Collections can also be shared by link

**Turso tables**: see `db/schema.ts` (the Auth.js adapter tables, user preferences and profiles, interactions, notifications, rankings, forum, shares, activity, email and signup logs, the admin audit log, cron runs, the AI usage and rate-limit counters); queries are in `db/queries/*.ts`.

- Nested arrays/objects (`Content[]`, `rankedItems`, poll `options`, `advancedFilters`)
  are stored as JSON text columns; timestamps are epoch-ms integers.
- Migrations: `npm run db:generate` then `npm run db:migrate` (or `db:push`); `db:studio` to inspect.
- Notifications use **polling** (`subscribeToNotifications` polls `/api/notifications`
  every 2 minutes, backing off to 10 while nothing changes, and not while the tab is hidden,
  `utils/notifications.ts`) - there is no client-side real-time listener.

### Unified Toast Notification System

- **Single toast system** replacing previous dual-system approach (ErrorToast.tsx removed)
- **Six toast types** with consistent styling and positioning:
    - `success` - Green checkmark for successful operations
    - `error` - Red X mark for error messages (unified from old ErrorToast system)
    - `watchlist-add` - Blue plus icon for adding to watchlist
    - `watchlist-remove` - Orange minus icon for removing from watchlist
    - `content-hidden` - Red eye-slash for hiding content
    - `content-shown` - Green eye for showing content
- **Components**:
    - `Toast.tsx` - Individual toast with slide animations and auto-dismiss (5s)
    - `ToastContainer.tsx` - Right-aligned positioning with responsive margins
    - `ToastManager.tsx` - State bridge component
- **Integration**: `ErrorHandler` class uses `showError()` from `useToast()` hook
- **State management**: Managed by `toastStore.toasts` array with MAX_TOASTS limit

### Modal System

- **Centralized modal state** via `modalStore` with content selection and auto-play preferences
- **Video player integration** using ReactPlayer with YouTube trailers
- **Audio control logic**: Different behavior for "Play" vs "More Info" buttons
    - Play button: `openModal(content, true, true)` - starts with sound
    - More Info button: `openModal(content, true, false)` - starts muted

### Search Implementation

- **Real-time search** with 300ms debounce and 2+ character minimum
- **URL synchronization** with shallow routing to maintain search state
- **Race condition prevention** with proper cleanup and state management
- **Custom hook**: `useSearch()` manages search logic and API calls

### Smart Search (AI-Powered)

- **Natural language query understanding** powered by Google Gemini 3.5 Flash-Lite (3.1 Flash-Lite as the backup)
- **Voice input** with live transcription using Web Speech API
- **Semantic concept recognition** ("rainy day vibes", "mind-bending thrillers")
- **Auto-detection** of media type preferences
- **Save results** as custom collections
- **Live preview** shows result count as user types
- **Custom hooks**: `useVoiceInput()` for voice integration

### Custom Collections

- **Three collection types**:
    1. **Manual**: Hand-picked content with drag-and-drop reordering
    2. **TMDB Genre-Based**: Collections based on genre filters
    3. **AI-Generated**: Created from natural language queries
- **Refreshing**: a weekly cron (Sunday, 02:00 UTC) re-fetches the cached results of genre collections with actor or director filters and notifies owners about new titles (`lib/jobs/collectionCache.ts`)
- **Visual indicators**: "Auto" badge, "+N" new items badge, "Updated X ago" timestamp
- **Limits**: 20 collections for authenticated users, 3 for guests
- **Advanced filters**: Year range, rating, cast, director, popularity, vote count
- **Sharing**: Generate shareable links with public view pages

#### Unified Genre System

The app uses a **unified genre system** that provides seamless genre handling across movies and TV shows:

**Core Concept:**

- Users see consistent genre names (Action, Fantasy, Sci-Fi, Romance, etc.) regardless of media type
- Behind the scenes, genres automatically map to correct TMDB genre IDs based on media type
- Collections store genres as string arrays like `['action', 'fantasy']` instead of numeric TMDB IDs

**Key Files:**

- `constants/unifiedGenres.ts` - 24 unified genre definitions with TMDB mappings
- `utils/genreMapping.ts` - Translation utilities (unified IDs ↔ TMDB IDs)
- `utils/collectionGenreUtils.ts` - Extract unified genres from content

**Storage Format:**

```typescript
// Old format (deprecated)
genres: [28, 14] // TMDB IDs

// New format (current)
genres: ['action', 'fantasy'] // Unified IDs
```

**Critical Mappings:**

- **Fantasy** → Movies: 14 (Fantasy) | TV: 10765 (Sci-Fi & Fantasy)
- **Sci-Fi** → Movies: 878 (Science Fiction) | TV: 10765 (Sci-Fi & Fantasy)
- **Romance** → Movies: 10749 (Romance) | TV: 18 (Drama - closest equivalent)
- **Action** → Movies: 28 (Action) | TV: 10759 (Action & Adventure)
- **Adventure** → Movies: 12 (Adventure) | TV: 10759 (Action & Adventure)
- **War** → Movies: 10752 (War) | TV: 10768 (War & Politics)

**Smart Deduplication:**
When users select multiple unified genres that map to the same TMDB genre, the system automatically deduplicates:

```typescript
// Example: User selects "Fantasy" + "Sci-Fi" for TV
// Both map to TMDB genre 10765 (Sci-Fi & Fantasy)
// System deduplicates to single API call with genre=10765
translateToTMDBGenres(['fantasy', 'scifi'], 'tv')
// Returns: [10765]  // Deduplicated!
```

**API Translation Layer:**
The `/api/custom-rows/[id]/content` route handles translation:

1. Receives collection with unified genres: `['fantasy', 'romance']`
2. Translates to TMDB IDs based on media type
3. For "both" media type, generates separate movie/TV genre sets
4. Makes TMDB API calls with correct genre IDs

**Type Definitions:**

- `types/collections.ts` - `genres?: string[]` (unified IDs)
- `constants/unifiedGenres.ts` - `UnifiedGenre` interface with movie/TV ID mappings

**Migration:**
New collections are created with unified genre IDs directly.

**Child Safety Integration:**
Each unified genre has a `childSafe` flag. When child safety mode is enabled, only child-safe genres appear in selectors.

### Rankings & Community

- **Create rankings** with drag-and-drop content and custom scores
- **Public/private** visibility controls
- **Community page** (`/community`) to browse public rankings, forums, and polls
- **Engagement**: Likes, view counts, threaded comment system
- **Comment features**: Nested replies, likes, delete by owner or ranking author
- **Sorting**: Recent, popular, most-liked, most-viewed, most-replied
- **Media type support**: Movies, TV shows, or mixed rankings

### Forum & Discussion Features

- **Discussion threads** with categorization (General, Movies, TV Shows, Recommendations, Rankings, Announcements)
- **Thread features**:
    - Create, read, update, delete threads
    - Reply system with nested support
    - Like/unlike threads and replies
    - View counts and engagement metrics
    - Thread owner can delete any replies
- **Polls system**:
    - Create polls with multiple options
    - Single or multiple-choice voting
    - Optional expiration dates
    - Real-time vote counting with percentages
    - Visual progress bars for results
    - Vote tracking per user (one vote per poll)
- **Forum categories**: General, Movies, TV Shows, Recommendations, Rankings, Announcements
- **Thread/Poll detail pages**:
    - `/community/thread/[id]` - Full thread view with replies
    - `/community/polls/[id]` - Interactive voting interface
- **Search & filtering**: Global search across threads and polls
- **Sorting options**: Recent, Popular, Most Replied, Most Voted
- **Authentication required**: All forum features require authentication (no guest access)
- **Turso/Drizzle backend**: Full CRUD via `db/queries/*` + `/api/threads`, `/api/polls`
- **Access control**: Server-side ownership checks in API routes (session-derived user id)
- **Reporting**:
    - A small flag button (`components/forum/ReportButton.tsx`) on a thread, on each reply and on a poll opens `ReportModal`
    - It shows only to a signed-in user and never on their own content; it is not on list cards
    - The one client path is `forumStore.reportContent` to `POST /api/reports`
    - The server answers 404 for a missing item or a hidden poll the reporter cannot see, 400 for the reporter's own item, and success without a second row when the reporter already has a pending report on the same item
    - Reports are limited to 10 per hour per user, and the reporter name comes from the profile
    - Admins act on reports in `/admin/content`: **Dismiss** (status `dismissed`) or **Remove content** (status `removed`)
    - Remove deletes the item with the owner's delete queries (`deleteThread`, `deleteReply`, `deletePoll`), so replies, likes and votes go with it, and closes every pending report on it (for a thread, also the reports on its replies)
    - Both actions record `reviewedBy` and `reviewedAt` on the report and write `report.dismiss` or `report.remove` to the admin audit log
    - Nobody is emailed or notified about a report

### Child Safety Mode

- **Content filtering** based on MPAA (movies) and TV ratings
- **Configurable threshold** in settings (G to NC-17 for movies, TV-Y to TV-MA for TV)
- **Server-side filtering** across all API routes
- **Cache invalidation** when mode changes
- **PIN protection**:
    - Numeric PIN of 4 to 6 digits (`types/childSafety.ts`), stored as a bcrypt hash
    - Session-based verification
    - Required to disable child safety mode
    - Guest users cannot set PINs
    - Visual "PIN Protected" badge

### Personalization & Recommendations

- **Interaction tracking** (10 types, weights in `INTERACTION_WEIGHTS` in `types/interactions.ts`):
    - view_modal, add_to_watchlist, remove_from_watchlist, like, unlike
    - play_trailer, hide_content, unhide_content, search, voice_search
- **90-day data retention** with auto-cleanup
- **Genre preference calculation** from weighted interactions
- **"For you" picks** (`/recommendations`, `lib/forYou.ts`):
    - The visitor picks at least 3 titles they love
    - TMDB similar and recommended lists give candidates; Gemini ranks them and writes a one-line reason each
    - The AI ranking is cached for a day per taste profile; a live call spends one unit of the daily AI quota
    - Without the AI (error or quota used up) the TMDB picks come back without reasons
- **Privacy controls**: Opt-out via `improveRecommendations` setting

### Notification System

- **In-app notifications** with bell icon in header
- **Polling** (`subscribeToNotifications` polls `/api/notifications` every 2 minutes, backing off to 10, paused while the tab is hidden) for updates
- **Notification types**:
    - Trending updates (the weekly trending digest)
    - System announcements
    - Collection shares
    - Ranking comments and likes (`ranking_comment`, `ranking_like`)
    - Forum replies and likes (`forum_reply`, `forum_like`)
- **Social notifications** (`lib/socialNotifications.ts`):
    - Created on the server, in the request that performs the like, comment or reply, by a direct call to `createNotificationOnce` (never over HTTP, never from the client)
    - Someone likes your ranking; comments on your ranking or replies to your comment; replies to your thread or your reply; likes your thread or your reply
    - Never about your own action
    - Each has a deterministic id (the like, or the comment or reply plus the recipient), so a like removed and added again does not notify twice
    - Gated by the recipient's `notifications.inApp` and `notifications.types.social` (missing means on)
    - A failure is logged and never fails the like, comment or reply
- **In-app only**: the site sends no notification emails; the only emails it sends by itself are the sign-in link (the admin composer sends only what an admin writes)
- **Features**:
    - Mark as read (individual or bulk)
    - Auto-dismiss after 30 days
    - Click actions (navigate to content/collection)
    - Unread badge count

## Configuration Files

### Environment Variables (.env.local)

`.env.example` is the authority: it lists every variable the code reads, grouped as required to run, optional features, optional limits with their defaults, and test-only values.
In short:

- Required: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AUTH_SECRET`, `TMDB_API_KEY` (query parameter auth for the v3 API)
- Smart search and the other AI features: `GEMINI_API_KEY`
- `CRON_SECRET` for the `/api/cron/*` routes
- `ADMIN_EMAILS` (server-side only, not NEXT_PUBLIC\* - the admin accounts' sign-in emails, comma-separated)
- Optional GitHub sign-in: `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`; Turnstile on the sign-in form: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
- Sentry DSN, Google Analytics measurement ID and the Cloudflare Web Analytics token (`NEXT_PUBLIC_*`, set at build time by the deploy workflow)
- Email (the magic-link sign-in and the admin composer; nothing else sends email): Cloudflare Email Service through the Worker's `send_email` binding `EMAIL`, from `EMAIL_FROM` (`net-trailers@n8builds.dev`, a `wrangler.jsonc` var); no API key. Every send goes through the capped email gate (`lib/email/gate.ts`)
- Image uploads: the Cloudflare R2 bucket binding `UPLOADS` (`wrangler.jsonc`, `lib/uploads.ts`); there is no variable for them
- Limits (AI quota, email caps, sign-in limits) have defaults and can be changed with the variables in `.env.example`

### Next.js Configuration

- **Image optimization** configured for TMDB image domains
- **Sentry integration** for error monitoring (errors and a small sample of traces, no Session Replay)
- **Security headers**: X-Frame-Options, CSP, HSTS, etc.
- **Performance optimizations** with package import optimization (disabled for @heroicons/react due to runtime errors)

### Sentry Monitoring

- **Server-side**: Configured via `instrumentation.ts` (Next.js 15 standard)
- **Client-side**: Configured via `instrumentation-client.ts`
- **Error filtering**: Ignores common browser errors and protects user privacy

### Cron Triggers (wrangler.jsonc, worker/crons.ts)

- **Two crons**, 02:00 UTC: trending (Monday) and collection cache (Sunday), each calling its `/api/cron/*` route
- **CRON_SECRET**: Security token to prevent unauthorized cron job execution

## Key Development Patterns

### Using Zustand Stores

**Store Selection Patterns:**

```typescript
// Select entire store
const { modal, openModal, closeModal } = useModalStore()

// Select specific slices (better performance)
const modal = useModalStore((state) => state.modal)
const openModal = useModalStore((state) => state.openModal)

// Select computed values
const showModal = useModalStore((state) => state.modal.isOpen)
```

**Common Store Actions:**

- `modalStore.openModal(content, autoPlay?, autoPlayWithSound?)` - Open content modal
- `toastStore.addToast(type, title, message?)` - Show toast notification
- `searchStore.setSearch(updater)` - Update search state
- `sessionStore.initializeAuthSession(userId)` - Initialize authenticated session
- `sessionStore.initializeGuestSession()` - Initialize guest session
- `rankingStore.createRanking(ranking)` - Create new ranking
- `notificationStore.markAsRead(notificationId)` - Mark notification as read

### User Data Isolation (Critical)

- The `authStore` tracks `userId` to prevent data mixing between users
- When switching users, stores are cleared before loading new data
- Auto-save in `useSessionData` validates user ID match before persisting
- Auth data loads asynchronously in background while UI shows defaults
- **Storage adapters**:
    - ApiStorageAdapter for authenticated users (Turso via `/api/user/preferences`)
    - LocalStorageAdapter for guest users (no cloud sync)

### Toast Notifications & Error Handling

- Use `useToast()` hook for all user notifications: `showSuccess()`, `showError()`, `showWatchlistAdd()`, etc.
- Use `createErrorHandler(showError)` from `utils/errorHandler.ts` for consistent error handling
- All errors are displayed as toast notifications
- API errors are automatically converted to user-friendly toast messages
- Loading state managed by `loadingStore.isLoading` and `loadingStore.setLoading()`

### Content Rendering

- Always use type-safe utility functions (`getTitle()`, `getYear()`, etc.) instead of direct property access
- Check content type with `isMovie()` or `isTVShow()` before accessing type-specific properties
- Use the discriminated union pattern for type safety

### State Updates

- Modal state changes should update all related atoms atomically
- Search state requires proper debouncing and URL synchronization
- Loading states should be set before async operations and cleared after
- Collections should validate media type before adding content

### Genre Handling

- **Always use unified genre IDs** (`string[]`) not TMDB genre IDs (`number[]`)
- Use `getUnifiedGenresByMediaType(mediaType)` to get available genres for genre selectors
- Use `translateToTMDBGenres(unifiedGenres, mediaType)` when making TMDB API calls
- Use `inferTopGenresFromContent(content, limit)` to extract genres from content items
- For collections with media type "both", use `translateToTMDBGenresForBoth(unifiedGenres)`
- Genre deduplication happens automatically in translation utilities
- Child safety filtering: Use `getChildSafeUnifiedGenres(mediaType)` to filter genres

### Testing

- Jest configured with React Testing Library and jsdom environment
- Tests should cover both movie and TV show content types
- Mock TMDB API responses in tests using the established patterns
- Mock Gemini AI responses for smart search tests
- Test DB operations with an in-memory libSQL (`file::memory:`) or mocked `db/queries/*`

## Important Notes

- **Zustand package**: Already installed and configured for all state management (see `stores/`)
- The project has been migrated from pnpm to npm - always use npm commands
- Development server runs on port 3000 by default
- TMDB API has rate limits (40 requests/second) - respect these in API calls
- **TMDB API v3**: Uses query parameter authentication (`?api_key=...`), NOT Bearer tokens
- Always clear build cache (`rm -rf .next`) if experiencing build issues
- When working on state: Use Zustand stores directly (`useAppStore`, `useSessionStore`, etc.)
- **Smart Search**: Requires the server-side `GEMINI_API_KEY` environment variable (not `NEXT_PUBLIC_*` - the key is never exposed to the client)
- **Scheduled jobs** (collection cache, trending digest): Require the CRON_SECRET environment variable
- **Unified Genre System**: Collections use `string[]` (unified IDs) not `number[]` (TMDB IDs)
    - Always translate to TMDB IDs before making API calls
    - Use utilities from `utils/genreMapping.ts` for translation

## Development Server Management

- **CRITICAL**: Kill existing dev servers before starting new ones to prevent multiple concurrent servers
- Use `KillShell` tool to terminate background processes before running new `npm run dev` commands
- Multiple dev servers cause port conflicts, performance issues, and build corruption
- Always check for running background bash processes and clean them up
- **IMPORTANT**: When creating development servers for testing purposes, ALWAYS kill them afterwards to prevent accumulation of background processes
- Clean up test servers immediately after verification to maintain system performance

## Component Architecture

### Component Organization (`components/`, one folder per area)

**Key component directories**:

- `components/auth/` - Authentication modals and account management
- `components/collections/` - Collection management UI, the collection wizard and editor
    - `components/collections/smart/` - Smart search pieces of the collection builder
- `components/rankings/` - Ranking creator, detail, cards, comments
- `components/smartSearch/` - AI search input, results and quota line
- `components/notifications/` - Notification panel
- `components/settings/` - Settings sections including child safety
- `components/sharing/` - Share modal and management
- `components/modals/` - Info modal and related components
    - `components/modals/list-selection/` - List selection modal sub-components
- `components/recommendations/` and `components/forYou/` - "For you" picks
- `components/admin/` - Admin portal and email composer
- `components/community/`, `components/forum/` - Community and forum UI
- `components/consent/` - Cookie consent banner

### Recent Refactoring

- **ListSelectionModal**: Split into a small modal plus the sub-components in `components/modals/list-selection/`
- **Store migration**: All components migrated from useAppStore to focused stores
- **Component splitting**: Phase 1-7 refactoring documented in `docs/archive/`

## Feature Flags & Toggles

- **Child Safety Mode**: Enable/disable via settings, requires PIN to disable
- **Improve Recommendations**: Privacy control for interaction tracking

## API Security

- **TMDB API Key**: Never exposed to client (server-side only)
- **Gemini API Key**: Server-side only (`GEMINI_API_KEY`, never `NEXT_PUBLIC_*`)
- **CRON_SECRET**: Protects cron job endpoints from unauthorized access
- **Input sanitization**: Gemini API routes sanitize input via `utils/inputSanitization.ts` (control-char removal, length limits, prompt-injection guards); admin custom-HTML emails use `sanitize-html` (serverless-safe; replaced isomorphic-dompurify)
- **Data access control**: Server-side ownership checks in API routes (session-derived user id)
- **Security headers**: CSP, HSTS, X-Frame-Options, etc.

### CSRF Protection

> **Documentation**: See `docs/security/CSRF_STATUS.md` for full details and `docs/security/SECURITY_CHANGELOG.md` for evolution history.

Global CSRF protection is implemented in `proxy.ts`:

- **Protected methods**: POST, PUT, DELETE, PATCH requests to `/api/*`
- **Safe methods**: GET, HEAD, OPTIONS are skipped (read-only)
- **Validation**: Exact origin matching via `new URL().origin` (prevents subdomain/prefix attacks)
- **Cron routes**: `/api/cron/*` requires valid CRON_SECRET (not path-based exemption)

**Key files:**

- `proxy.ts` - Global proxy with CSRF protection
- `lib/csrfProtection.ts` - Origin validation logic, `validateServerActionOrigin()` helper

**Server Actions:**

Server actions bypass `proxy.ts` and must call `validateServerActionOrigin()` directly:

```typescript
'use server'
import { headers } from 'next/headers'
import { validateServerActionOrigin } from '@/lib/csrfProtection'

export async function myAction() {
    const headersList = await headers()
    if (!validateServerActionOrigin(headersList)) {
        throw new Error('CSRF validation failed')
    }
    // ... action logic
}
```

**Automated Guards**:

- `__tests__/security/serverActionCsrf.test.ts` - Scans for unprotected server actions
- `__tests__/security/routeHandlerCsrf.test.ts` - Ensures mutations are under `/api/*`

**IMPORTANT**: API auth is the Auth.js session cookie (validated server-side via `withAuth`/`auth()`), not a client-supplied token. The only CSRF bypass is a verified `CRON_SECRET` for `/api/cron/*`.

## User Assets

- **Screenshots**: large screenshots are kept outside the repo; do not add them here
- When the user mentions screenshots, look in the screenshots folder named in their global instructions and read the most recent file
- Screenshots may contain setup instructions, error messages, or UI mockups relevant to development tasks

## Admin Email System

### Features

- **Two Email Templates**:
    - **Announcement**: Plain text emails with subject and message
    - **Custom HTML**: Rich formatted emails using TipTap rich text editor
- **Recipients**: chosen in the composer (`/api/admin/users/filtered`, `/api/admin/email/recipients`)
- **Email Preview**: Live preview with actual user data before sending
- **Batch Email Sending**: Process up to 100 recipients per request
- **Email History**: Track sent emails with counts and metadata

### Security Measures

- **Rate Limiting**:
    - Admin limit: 100 emails per hour, and a recipient limit of 3 admin emails per day per user, both set in `app/api/admin/email/send/route.ts`
    - Plus the site-wide daily and monthly caps (`lib/email/gate.ts`)
    - All of them are durable counters in Turso (`lib/durableLimit.ts`), not in memory
    - A send that hits a limit is refused (`EmailLimitError`)
- **XSS Prevention**:
    - `sanitize-html` sanitization on all custom HTML content (serverless-safe; replaced isomorphic-dompurify)
    - Shared `CUSTOM_HTML_SANITIZE_OPTIONS` in `lib/email/email-validation.ts`
    - Allowed tags: p, br, strong, em, u, h1-h3, ul, ol, li, a
    - HTTPS-only links enforced via sanitize-html `allowedSchemes: ['https']`
- **Input Validation**:
    - Subject: max 200 characters
    - Message: max 10,000 characters
    - HTML: max 50,000 characters
    - Recipient limit: max 100 per request
- **CSRF Protection**: All endpoints use authenticatedFetch()
- **Admin-Only Access**: `ADMIN_EMAILS` verification via session (server-side only)
- **PII Minimization**: Email history stores counts, not recipient emails

### CAN-SPAM Compliance

- **Unsubscribe Tokens**: Crypto-secure 64-character hex tokens
- **Batch Token Generation**: batchEnsureUnsubscribeTokens() for performance
- **Transaction Safety**: Drizzle/libSQL transactions prevent race conditions
- **Unsubscribe Links**: Automatically included in all emails

### Key Files

- `lib/email/email-validation.ts` - Centralized validation and sanitization config
- `lib/email/gate.ts` - The capped email gate every send goes through
- `lib/durableLimit.ts` - The durable counters behind the limits
- `lib/email/unsubscribe-token.ts` - Token generation and management
- `app/api/admin/email/send/route.ts` - Email sending endpoint
- `app/api/admin/email/preview/route.ts` - Preview endpoint
- `components/admin/EmailComposer.tsx` - UI for composing emails
- `components/admin/EmailPreviewModal.tsx` - Preview modal component

### Implementation Notes

- **Admin templates**: only `announcement` and `custom` exist (`lib/admin/schemas.ts`); the trending digest is a cron job in `lib/jobs/` that creates in-app notifications only
- **Batch optimization**: 100+ per-user lookups → 1 batched DB read
- **Graceful degradation**: Returns null when there is no email binding (off Workers)
- **Template system**: React Email components prevent injection

## Key Metrics

Counts go stale, so count from the code when you need one (for example `find app/api -name route.ts`).
Roughly: about 100 API route handlers, 19 Zustand stores, over 200 component files and about 1,700 commits.

<!-- release-kit -->

## Commits and releases

- Write every commit message as a Conventional Commit: `type(scope): subject`, with type one of feat, fix, perf, security, refactor, docs, test, build, ci, chore, style, revert. A hook and a CI check reject anything else; see RELEASING.md.
- Use `feat` and `fix` only for changes a user would notice: they become the release notes and the public build log.
- Write those subjects as patch notes, for users: what they can now do or what works better, not the file, library or test you touched. When the subject must stay technical, add a `Release-note: <plain sentence>` line to the body, or `Release-note: skip` for a change no user would notice.
- Don't bump versions, edit CHANGELOG.md or releases.json, or create tags by hand: `npm run release` does all of it.
- Land changes through pull requests: a pre-push hook blocks pushing straight to main or a release branch, force pushes and moving release tags. Don't get around it with `--no-verify` or `RELEASE_KIT_ALLOW_DIRECT_PUSH=1` (that is for emergencies the owner asks for, and a Direct push alarm reports it either way).

<!-- /release-kit -->
