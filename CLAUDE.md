# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Start with `docs/HANDOFF.md`**: it has the current status, open problems, owner blockers and next steps.

## Development Commands

```bash
npm run dev          # Start development server (runs on port 3000 by default)
npm run build        # Build for production
npm run start        # Start production server
npm run lint         # Run ESLint
npm run lint:fix     # Fix ESLint issues automatically
npm run type-check   # Run TypeScript type checking without emitting files
npm test             # Run Jest tests
npm run test:watch   # Run tests in watch mode
npm run test:coverage # Run tests with coverage report
npm run test:ci      # Run tests in CI mode (no watch, with coverage)
npm run db:generate  # Generate a Drizzle migration from db/schema.ts
npm run db:migrate   # Apply migrations to Turso
npm run db:push      # Push schema directly to Turso (dev)
npm run db:studio    # Open Drizzle Studio to inspect the database
```

## Architecture Overview

### State Management Architecture (Zustand)

The app uses **Zustand** with **18 focused stores** (migrated from monolithic "god store"):

- **Direct store usage**: Components use Zustand hooks directly (e.g., `useAppStore()`, `useSessionStore()`)
- **No provider wrapper**: Zustand stores work without a root provider component
- **Type-safe selectors**: Use store selectors for optimal performance and type safety
- **Storage adapters**: ApiStorageAdapter (auth users → Turso via `/api/user/preferences`) and LocalStorageAdapter (guests)
- **Store factory pattern**: createUserStore.ts for shared auth/guest store logic

**Zustand Stores** (18 total):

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
- `stores/notificationStore.ts` - In-app notifications with real-time sync

**Search & Discovery Stores**:

- `stores/searchStore.ts` - Search state and filters
- `stores/smartSearchStore.ts` - AI search state and conversation
- `stores/customRowsStore.ts` - Custom collections (system + user-created)

**Safety & Community Stores**:

- `stores/childSafetyStore.ts` - Child safety PIN and settings
- `stores/rankingStore.ts` - Rankings, comments, and likes
- `stores/forumStore.ts` - Forum threads, polls, and community discussions

**Type Definitions**:

- `types/shared.ts` - Shared type definitions (UserPreferences, UserSession, SessionType, etc.)
- `types/userLists.ts` - Collection types (CollectionType, UserList, AdvancedFilters, ShareSettings)
    - **Note**: `genres` field uses `string[]` (unified genre IDs) not `number[]` (TMDB IDs)
- `types/customRows.ts` - Custom row types with `string[]` genre fields
- `types/rankings.ts` - Ranking and comment types
- `types/forum.ts` - Forum types (Thread, ThreadReply, Poll, PollVote, ForumCategory, etc.)

### Content Type System

The app handles both movies and TV shows through a unified type system:

- **Base interface**: `BaseContent` for shared properties
- **Discriminated unions**: `Movie` and `TVShow` interfaces with `media_type` discriminator
- **Type guards**: `isMovie()` and `isTVShow()` for runtime type checking
- **Utility functions**: `getTitle()`, `getYear()`, `getContentType()`, `getRating()`, `getReleaseDate()`, `getRuntime()` for consistent property access across content types

### API Architecture

- **49 Internal API routes** (`/api/movies/*`, `/api/search`, `/api/gemini/*`, etc.) proxy TMDB API calls
- **TMDB integration** via query parameter authentication (`?api_key=...`) - TMDB API v3 requirement
- **Gemini AI integration** via `/api/gemini/analyze` and related endpoints for smart search
- **Comprehensive error handling** via `utils/errorHandler.ts` with user-friendly messages
- **Input sanitization** via `utils/inputSanitization.ts` on all Gemini API routes (XSS protection)
- **Rate limiting**: Respects TMDB's 40 requests/second limit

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
- `/api/smart-search` - AI-powered search
- `/api/smart-suggestions/preview` - Live preview of results
- `/api/ai-suggestions` - Collection name suggestions
- `/api/generate-row` - Generate custom row from query
- `/api/surprise-query` - Random query generator

**Collections & Recommendations**:

- `/api/collections/duplicate` - Duplicate collection
- `/api/custom-rows/[id]/content` - Fetch row content
- `/api/recommendations/personalized` - For you recommendations
- `/api/recommendations/similar/[id]` - Similar content

**Sharing & Social**:

- `/api/shares/create` - Create share link
- `/api/shares/[shareId]` - Get shared content
- `/api/public-profile/[userId]` - Public profile data

**Cron Jobs**:

- `/api/cron/update-trending` - Update trending notifications (daily at 2 AM UTC)

**Admin Email System**:

- `/api/admin/email/send` - Send announcement or custom HTML emails
- `/api/admin/email/preview` - Preview email before sending
- `/api/admin/email/history` - Get email sending history
- `/api/admin/users/filtered` - Get filtered user list for email targeting
- `/api/admin/check` - Server-side admin verification endpoint

### Authentication & User Data System

- **Auth.js (NextAuth v5)** with the email magic-link provider only (`auth.ts`,
  `@auth/drizzle-adapter`, database sessions). Cookie-based sessions — no bearer tokens.
- **Guest mode** for demo access without authentication
- **Data Storage**:
    - Authenticated users: **Turso (libSQL/SQLite) via Drizzle** — all access is
      server-mediated through API routes (the client cannot talk to Turso directly)
    - Guest users: Browser localStorage at `nettrailer_guest_data_{guestId}`
    - Session persistence: Auth.js session cookie (validated server-side)
- **User Isolation**: API routes derive the user id from the session (`withAuth` /
  `currentUserId()`), never from the request body — a user only ever reads/writes their own rows
- **Admin**: identified by sign-in email via `ADMIN_EMAILS` (`lib/admin.ts`, `session.user.isAdmin`)
- **Public Profiles**: `/users/[userId]` routes show public profiles with rankings and collections

**Turso tables** (Drizzle schema in `db/schema.ts`; queries in `db/queries/*.ts`):

```
Auth.js adapter: user, account, session, verificationToken
User data:       user_preferences (the former users/{userId} blob as one JSON column),
                 profiles, interactions, interaction_summary, notifications,
                 watch_history, child_safety_pins
Rankings:        rankings, ranking_comments, ranking_likes, comment_likes
Forum:           threads, thread_replies, thread_likes, reply_likes, polls, poll_votes
Social & misc:   shares (collection snapshots), user_activity, user_badges,
                 user_follows, content_reports, admin_emails (counts only), signup_log
```

- Nested arrays/objects (`Content[]`, `rankedItems`, poll `options`, `advancedFilters`)
  are stored as JSON text columns; timestamps are epoch-ms integers.
- Migrations: `npm run db:generate` then `npm run db:migrate` (or `db:push`); `db:studio` to inspect.
- Notifications use **polling** (`subscribeToNotifications` polls `/api/notifications`
  every 30s) — there is no client-side real-time listener.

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
    2. **TMDB Genre-Based**: Auto-updating collections based on genre filters
    3. **AI-Generated**: Created from natural language queries
- **Auto-updating**: Daily cron job (2 AM UTC) checks for new content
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
- `scripts/migrate-genres-to-unified.ts` - Migration script for existing collections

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

- `types/userLists.ts` - `genres?: string[]` (unified IDs)
- `types/customRows.ts` - All genre fields use `string[]`
- `constants/unifiedGenres.ts` - `UnifiedGenre` interface with movie/TV ID mappings

**Migration:**
New collections are created with unified genre IDs directly. (The legacy
`migrate:genres` Firestore script was removed in the Turso migration.)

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

### Child Safety Mode

- **Content filtering** based on MPAA (movies) and TV ratings
- **Configurable threshold** in settings (G to NC-17 for movies, TV-Y to TV-MA for TV)
- **Server-side filtering** across all API routes
- **Cache invalidation** when mode changes
- **PIN protection**:
    - 4-digit numeric PIN with bcrypt encryption
    - Session-based verification
    - Required to disable child safety mode
    - Guest users cannot set PINs
    - Visual "PIN Protected" badge

### Personalization & Recommendations

- **Interaction tracking** (10 types):
    - view_modal (+1), add_to_watchlist (+3), remove_from_watchlist (-1)
    - like (+5), unlike (-5), play_trailer (+2)
    - hide_content (-5), unhide_content (+1), search (+1), voice_search (+1)
- **90-day data retention** with auto-cleanup
- **Genre preference calculation** from weighted interactions
- **"Recommended For You" row**:
    - Based on top 3 preferred genres
    - Hybrid algorithm (genre + TMDB similar content)
    - Minimum rating 7.0, sorted by popularity
    - Excludes already-seen content
    - 6-hour cache with smart refresh
- **Privacy controls**: Opt-out via `improveRecommendations` setting

### Notification System

- **In-app notifications** with bell icon in header
- **Polling** (`subscribeToNotifications` polls `/api/notifications` every 30s) for updates
- **Notification types**:
    - Trending updates (watchlist items trending)
    - System announcements
    - Collection shares
    - Ranking comments and likes
- **Features**:
    - Mark as read (individual or bulk)
    - Auto-dismiss after 30 days
    - Click actions (navigate to content/collection)
    - Unread badge count

## Configuration Files

### Environment Variables (.env.local)

Required environment variables are documented in the file with setup instructions for:

- Turso: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
- Auth.js: `AUTH_SECRET` (sign-in is by emailed link only)
- TMDB API key (query parameter auth for v3 API)
- Google Gemini API key (for smart search)
- CRON_SECRET (for auto-updating collections)
- ADMIN_EMAILS (server-side only, not NEXT_PUBLIC\* — the admin accounts' sign-in emails, comma-separated)
- Sentry DSN (for error monitoring)
- Google Analytics measurement ID
- Email (magic-link sign-in and every other email): Cloudflare Email Service through the Worker's `send_email` binding `EMAIL`, from `EMAIL_FROM` (`net-trailers@n8builds.dev`, a `wrangler.jsonc` var); no API key. Every send goes through the capped email gate (`lib/email/gate.ts`)
- `BLOB_READ_WRITE_TOKEN` (Vercel Blob — image uploads)

### Next.js Configuration

- **Image optimization** configured for TMDB image domains
- **Sentry integration** with webpack plugin for error monitoring
- **Security headers**: X-Frame-Options, CSP, HSTS, etc.
- **Performance optimizations** with package import optimization (disabled for @heroicons/react due to runtime errors)

### Sentry Monitoring

- **Server-side**: Configured via `instrumentation.ts` (Next.js 15 standard)
- **Client-side**: Configured via `instrumentation-client.ts`
- **Error filtering**: Ignores common browser errors and protects user privacy

### Cron Triggers (wrangler.jsonc, worker/crons.ts)

- **Three crons**, 02:00 UTC: trending (Monday), collection cache (Sunday), social digest (Wednesday), each calling its `/api/cron/*` route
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
- `sessionStore.initializeGuestSession(guestId)` - Initialize guest session
- `customRowsStore.addCustomRow(row)` - Add custom collection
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

- **Zustand package**: Already installed and configured for all state management (17 focused stores)
- The project has been migrated from pnpm to npm - always use npm commands
- Development server runs on port 3000 by default
- TMDB API has rate limits (40 requests/second) - respect these in API calls
- **TMDB API v3**: Uses query parameter authentication (`?api_key=...`), NOT Bearer tokens
- Always clear build cache (`rm -rf .next`) if experiencing build issues
- When working on state: Use Zustand stores directly (`useAppStore`, `useSessionStore`, etc.)
- **Smart Search**: Requires the server-side `GEMINI_API_KEY` environment variable (not `NEXT_PUBLIC_*` — the key is never exposed to the client)
- **Auto-updating collections**: Requires CRON_SECRET environment variable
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

### Component Organization (35,682 lines across 100+ components)

**Key component directories**:

- `components/auth/` - Authentication modals and account management
- `components/collections/` - Collection management UI
- `components/customRows/` - Custom row wizard and editor
    - `components/customRows/smart/` - Smart search components
- `components/rankings/` - Ranking creator, detail, cards, comments
- `components/smartSearch/` - AI search overlay and results
- `components/notifications/` - Notification panel
- `components/settings/` - Settings sections including child safety
- `components/sharing/` - Share modal and management
- `components/modals/` - Info modal and related components
    - `components/modals/list-selection/` - List selection modal (17 sub-components)
- `components/recommendations/` - Recommended for you row

### Recent Refactoring

- **ListSelectionModal**: Split from 1000-line monolith to 357 lines + 17 sub-components
- **Store migration**: All components migrated from useAppStore to focused stores
- **Component splitting**: Phase 1-7 refactoring documented in `docs/archive/`

## Feature Flags & Toggles

- **Child Safety Mode**: Enable/disable via settings, requires PIN to disable
- **Improve Recommendations**: Privacy control for interaction tracking
- **Portfolio Banner**: Toggleable in settings

## API Security

- **TMDB API Key**: Never exposed to client (server-side only)
- **Gemini API Key**: Server-side only (`GEMINI_API_KEY`, never `NEXT_PUBLIC_*`)
- **CRON_SECRET**: Protects cron job endpoints from unauthorized access
- **Input sanitization**: Gemini API routes sanitize input via `utils/inputSanitization.ts` (control-char removal, length limits, prompt-injection guards); admin custom-HTML emails use `sanitize-html` (serverless-safe; replaced isomorphic-dompurify)
- **Data access control**: Server-side ownership checks in API routes (session-derived user id) — replaces Firestore security rules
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

**Automated Guards** (63 tests):

- `__tests__/security/serverActionCsrf.test.ts` - Scans for unprotected server actions
- `__tests__/security/routeHandlerCsrf.test.ts` - Ensures mutations are under `/api/*`

**IMPORTANT**: API auth is the Auth.js session cookie (validated server-side via `withAuth`/`auth()`), not a client-supplied token. The only CSRF bypass is a verified `CRON_SECRET` for `/api/cron/*`.

## User Assets

- **Screenshots**: User screenshots are stored in `/home/natkins/win-res/screenshots`
- When the user mentions screenshots, check this directory using the Read or Glob tools
- Screenshots may contain setup instructions, error messages, or UI mockups relevant to development tasks

## Admin Email System

### Features

- **Two Email Templates**:
    - **Announcement**: Plain text emails with subject and message
    - **Custom HTML**: Rich formatted emails using TipTap rich text editor
- **User Filtering**: Target all users, authenticated only, or guest users only
- **Email Preview**: Live preview with actual user data before sending
- **Batch Email Sending**: Process up to 100 recipients per request
- **Email History**: Track sent emails with counts and metadata

### Security Measures

- **Rate Limiting**:
    - Admin limit: 100 emails per hour (in-memory cache)
    - Recipient limit: 3 emails per day per user
    - Returns 429 with Retry-After header on limit exceeded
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
- `lib/email/rate-limiter.ts` - Admin and recipient rate limiting
- `lib/email/unsubscribe-token.ts` - Token generation and management
- `app/api/admin/email/send/route.ts` - Email sending endpoint
- `app/api/admin/email/preview/route.ts` - Preview endpoint
- `components/admin/EmailComposer.tsx` - UI for composing emails
- `components/admin/EmailPreviewModal.tsx` - Preview modal component

### Implementation Notes

- **Trending/Social templates**: Not implemented (returns 501 Not Implemented)
- **Announcement/Custom templates**: Fully functional and production-ready
- **Batch optimization**: 100+ per-user lookups → 1 batched DB read
- **Graceful degradation**: Returns null when there is no email binding (off Workers)
- **Template system**: React Email components prevent injection

## Key Metrics

- **Codebase size**: 35,682 lines (components), ~50,000+ total (estimated)
- **Total commits**: 380+
- **Features completed**: 13 major feature sets (including admin email system)
- **Documentation**: guides at the root and in `docs/`; finished plans and reviews are in `docs/archive/` (history only, do not treat as current)
- **API routes**: 49+ (including 5 admin email routes)
- **Zustand stores**: 18 focused stores
- **Components**: 100+ React components
- **Development time**: ~3 months active development
- **Production status**: Production-ready with comprehensive security measures

<!-- release-kit -->

## Commits and releases

- Write every commit message as a Conventional Commit: `type(scope): subject`, with type one of feat, fix, perf, security, refactor, docs, test, build, ci, chore, style, revert. A hook and a CI check reject anything else; see RELEASING.md.
- Use `feat` and `fix` only for changes a user would notice: they become the release notes and the public build log.
- Write those subjects as patch notes, for users: what they can now do or what works better, not the file, library or test you touched. When the subject must stay technical, add a `Release-note: <plain sentence>` line to the body, or `Release-note: skip` for a change no user would notice.
- Don't bump versions, edit CHANGELOG.md or releases.json, or create tags by hand: `npm run release` does all of it.
- Land changes through pull requests: a pre-push hook blocks pushing straight to main or a release branch, force pushes and moving release tags. Don't get around it with `--no-verify` or `RELEASE_KIT_ALLOW_DIRECT_PUSH=1` (that is for emergencies the owner asks for, and a Direct push alarm reports it either way).

<!-- /release-kit -->
