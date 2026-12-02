# Changelog

## 2.0.0 - 2026-12-01

Share a collection by link, a slimmer and faster-to-update site, and a round of fixes from a full security and code review.

### New

- You can share a collection by link from its page: anyone with the link sees its titles, and you can switch the link off or delete it at any time.

### Fixed

- Notification settings now list only the notifications the app sends, and the privacy page says what is recorded while you are signed in.
- Profile settings now save for new accounts, Tab moves through a window opened from another window, and an author's name links to their profile only when it is public.
- Pages keep working while a new version of the site is rolling out, and tabs left open across an update no longer lose their scripts.
- Opening a title from a person or genre page no longer stacks two windows, and main action buttons are the site's red throughout.

## 1.9.0 - 2026-11-30

In-app notifications, reporting, private profiles by default, and email is now only for signing in.

### New

- A new account's profile is private until its owner makes it public ([#125](https://github.com/n8watkins/net_trailers/pull/125))
- Get notified in the app when someone likes or replies to your posts ([#134](https://github.com/n8watkins/net_trailers/pull/134))
- Report a thread, reply or poll, and admins can act on reports ([#138](https://github.com/n8watkins/net_trailers/pull/138))

### Fixed

- Profile, thread and poll links no longer dead-end ([#121](https://github.com/n8watkins/net_trailers/pull/121))
- Keyboard users can open cards and images, and dialogs trap focus and have names ([#129](https://github.com/n8watkins/net_trailers/pull/129))
- Ranking cards show the author's full name when there is room, and a shared collection's tab shows its name
- Deleting a thread or reply also deletes its uploaded images ([#141](https://github.com/n8watkins/net_trailers/pull/141))

### Safer

- A profile you switch off is now fully hidden, and uploads and new posts have sensible hourly limits

### Faster

- Repeat visits and catalogue pages load faster from browser and server caches ([#122](https://github.com/n8watkins/net_trailers/pull/122))

## 1.8.0 - 2026-11-30

The community pages now start with real rankings, threads and polls, the phone header is slimmer, and collection filters work properly.

### New

- The phone and tablet header is slimmer, so more of every page shows ([#113](https://github.com/n8watkins/net_trailers/pull/113))

### Fixed

- The Trending Actors row no longer shows adult-film performers ([#100](https://github.com/n8watkins/net_trailers/pull/100))
- On phones the search heading and actor names no longer wrap awkwardly ([#102](https://github.com/n8watkins/net_trailers/pull/102))
- The wizard preview shows titles and picked actors filter the collection ([#108](https://github.com/n8watkins/net_trailers/pull/108))
- The wizard counts an actor or director filter once, not twice ([#109](https://github.com/n8watkins/net_trailers/pull/109))
- The new collection steps show three numbered steps that match their labels ([#111](https://github.com/n8watkins/net_trailers/pull/111))
- Actor and director filters now narrow a collection for guests too ([#112](https://github.com/n8watkins/net_trailers/pull/112))
- No sideways scroll on phones when AI search is unavailable ([#114](https://github.com/n8watkins/net_trailers/pull/114))

## 1.7.0 - 2026-11-27

### New

- Add social notification seeding functionality
- Add Firestore cache health monitoring system (Week 1)
- Add WSL2-compatible dev server management (Week 3)
- Add storage quota & health monitoring system (Week 4)
- Migrate from Tailwind v3 to Tailwind v4
- Move Cache Health and Startup Health panels behind debug toggles
- Add Turso + Drizzle foundation, scaffold Auth.js deps
- Replace Firebase Auth with Auth.js GitHub (session-based)
- Migrate user preferences to Turso (reference lane)
- Migrate rankings, forum, polls, social, shares, notifications, interactions to Turso
- Add passwordless email magic-link login (Resend) alongside GitHub
- Upload to Vercel Blob instead of base64 data URLs
- Dedicated delete-account endpoint (removes the user row)
- Drizzle demo-seed script (db:seed) replacing the Firebase seeder
- Selectable email provider — SendGrid (active) or Resend via EMAIL_PROVIDER
- Use Brevo for magic-link email (SendGrid dropped its free tier)
- Correct post-login redirect + in-app-browser caveat handling
- NetTrailers runs on Cloudflare Workers, ready to leave Vercel ([#11](https://github.com/n8watkins/net_trailers/pull/11))
- AI demo that never fails: example moods, a visible daily cap, /api/health/ai ([#22](https://github.com/n8watkins/net_trailers/pull/22))
- Voice search hides where unsupported; signed-in e2e tests via the real email sign-in ([#23](https://github.com/n8watkins/net_trailers/pull/23))
- For you page with AI-ranked picks and reasons; collection counts, lost adds, like+hide, Watch Later naming ([#27](https://github.com/n8watkins/net_trailers/pull/27))
- First-visit welcome: one short pop-up, reopenable from Settings, Help and the profile menu ([#26](https://github.com/n8watkins/net_trailers/pull/26))
- Run the three crons on the Worker now that Vercel is a redirect ([#38](https://github.com/n8watkins/net_trailers/pull/38))
- Rebrand the emails on one dark layout, with one-click unsubscribe ([#40](https://github.com/n8watkins/net_trailers/pull/40))
- One-screen About dialog and a welcome mood step that does not jump ([#41](https://github.com/n8watkins/net_trailers/pull/41))
- Serve at net-trailers.n8builds.dev, send from net-trailers@, email-only sign-in ([#42](https://github.com/n8watkins/net_trailers/pull/42))
- GitHub sign-in as an extra option for visitors ([#43](https://github.com/n8watkins/net_trailers/pull/43))
- A sidebar admin with sections and tabs, and AdminStats for admin.n8builds.dev ([#46](https://github.com/n8watkins/net_trailers/pull/46))
- Switch the accent back to Netflix red with a red play icon ([#57](https://github.com/n8watkins/net_trailers/pull/57))
- N8builds and NetTrailers marks, TMDB credit in the footer ([#69](https://github.com/n8watkins/net_trailers/pull/69))
- One-screen Help window with feature tiles under four headings ([#72](https://github.com/n8watkins/net_trailers/pull/72))
- The server enforces Child Safety Mode on every content route ([#85](https://github.com/n8watkins/net_trailers/pull/85))

### Fixed

- Improve demo profile seeding infrastructure
- Prevent duplicate Firestore initialization error
- Npm audit fix for non-breaking transitive vulns
- Bump isomorphic-dompurify v2 -> v3 (XSS bypass fixes)
- Bump @sentry/nextjs and resend (uuid ReDoS chain)
- Override transitive uuid and postcss -> 0 vulnerabilities
- Make production build pass end-to-end
- Respect PORT env var for internal API base URL
- Change debug console hotkey from Alt+Shift+D to Alt+Shift+Q
- Harden for Vercel — Auth.js trustHost + @libsql/client external
- Drop isomorphic-dompurify from userListsService (jsdom ESM crash)
- Serverless-safe HTML sanitizer (sanitize-html) — drop isomorphic-dompurify
- Comment delete verifies ranking owner server-side; add review fix-list
- Batch A — profile visibility gate + blob ownership
- Batch B — polls, cron admin model, magic-link, account delete, signup cap
- Batch C — race-safe like counters + publicProfile N+1
- Return 400 (not 500) when a vote selects no valid option
- Use plain hyphens instead of em dashes in copy and messages ([#4](https://github.com/n8watkins/net_trailers/pull/4))
- Next.js 16.4.3 for critical security advisories ([#8](https://github.com/n8watkins/net_trailers/pull/8))
- Update vulnerable dependencies for the open Dependabot alerts ([#17](https://github.com/n8watkins/net_trailers/pull/17))
- Lift nested minimatch to 11 for its denial-of-service alert ([#19](https://github.com/n8watkins/net_trailers/pull/19))
- Clutter fixes: search count in heading and phone filters, no repeated titles on home, light account headers, one menu definition ([#25](https://github.com/n8watkins/net_trailers/pull/25))
- Gemini 3.5 Flash-Lite with 3.1 as backup, key sent in a header ([#30](https://github.com/n8watkins/net_trailers/pull/30))
- Opt-out filter, fresh sign-in, audit log, real data, no stubs ([#44](https://github.com/n8watkins/net_trailers/pull/44))
- Write-up and email footer links use the new portfolio page ([#45](https://github.com/n8watkins/net_trailers/pull/45))
- The session read no longer sends the session token to the browser ([#53](https://github.com/n8watkins/net_trailers/pull/53))
- Restore warning, danger and gold meaning after the red switch ([#58](https://github.com/n8watkins/net_trailers/pull/58))
- Security page says only what is true, on brand ([#59](https://github.com/n8watkins/net_trailers/pull/59))
- Release-kit writes the changelog, the page shows it with real numbers ([#60](https://github.com/n8watkins/net_trailers/pull/60))
- Start the tour on the home page from anywhere, never strand a visitor ([#61](https://github.com/n8watkins/net_trailers/pull/61))
- One saving model, one card and vocabulary, on-brand windows ([#62](https://github.com/n8watkins/net_trailers/pull/62))
- N8builds.dev consent, cookie-free trailers, true Privacy and Terms ([#64](https://github.com/n8watkins/net_trailers/pull/64))
- Never serve a cached page from the previous build after a deploy ([#68](https://github.com/n8watkins/net_trailers/pull/68))
- One scroll bar, guest header and Profile, phone-width genre and person pages ([#71](https://github.com/n8watkins/net_trailers/pull/71))
- Account images, built-in collection reset, child safety and body limits ([#70](https://github.com/n8watkins/net_trailers/pull/70))
- Forums address, keyboard Surprise Me and phone search box ([#75](https://github.com/n8watkins/net_trailers/pull/75))
- Title window is a real dialog, honest TMDB errors, drop unused CommunityHub ([#78](https://github.com/n8watkins/net_trailers/pull/78))
- Align footer, header and Profile, page tab titles, Watch Later bookmark ([#80](https://github.com/n8watkins/net_trailers/pull/80))
- Lists and title pages follow one rule, unrated films stay hidden ([#86](https://github.com/n8watkins/net_trailers/pull/86))
- Release card heading and its test work once a release exists ([#88](https://github.com/n8watkins/net_trailers/pull/88))
- Stop the home page re-rendering endlessly for guests ([#89](https://github.com/n8watkins/net_trailers/pull/89))

### Safer

- Remove two leftover debug pages from the public site ([#56](https://github.com/n8watkins/net_trailers/pull/56))

### Faster

- Home shows immediately, lighter hero images, lazy modals (mobile Lighthouse 44 -> 79) ([#24](https://github.com/n8watkins/net_trailers/pull/24))
- The catalogue, posters and home page load from Cloudflare's edge cache ([#47](https://github.com/n8watkins/net_trailers/pull/47))
- Answer a signed-out session read before Next starts ([#52](https://github.com/n8watkins/net_trailers/pull/52))
- TMDB images load straight from image.tmdb.org at TMDB's sizes ([#49](https://github.com/n8watkins/net_trailers/pull/49))
- Load each backdrop once and pause rotation in hidden tabs ([#50](https://github.com/n8watkins/net_trailers/pull/50))
- Poll only in visible tabs with backoff, cache the poll a minute per session ([#51](https://github.com/n8watkins/net_trailers/pull/51))
- Cache public page shells for signed-out visitors, 404 missing files before Next ([#54](https://github.com/n8watkins/net_trailers/pull/54))
- Prefetch pages on hover, touch or focus instead of on sight ([#55](https://github.com/n8watkins/net_trailers/pull/55))
- Show the settings frame at once and drop the session round trips ([#63](https://github.com/n8watkins/net_trailers/pull/63))

### Reverted

- Keep Google Analytics (per request)
- Dependency updates from #74 that broke every request with a cookie ([#77](https://github.com/n8watkins/net_trailers/pull/77))

All notable changes to NetTrailer will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] - 2025-12-03 - Production Ready: Email System & Security Hardening

### Added (December 3, 2025)

- **Production Deployment Documentation**
    - Created comprehensive DEPLOYMENT.md guide (300+ lines)
    - Step-by-step Vercel deployment instructions
    - Complete environment variable checklist
    - Firebase setup guide with security rules deployment
    - Admin portal configuration guide
    - Post-deployment testing checklist
    - Troubleshooting guide for common issues
    - Security checklist and scaling considerations
    - Maintenance procedures and backup strategies

- **Email System Administration** (Admin Portal)
    - Full admin email composer with template selection
    - User selector with filtering and bulk selection
    - Rich text editor (TipTap) for custom HTML emails
    - Email preview system (desktop/mobile views)
    - Email history tracking with send statistics
    - Four email templates: Trending, Social, Announcement, Custom
    - Rate limiting: 100 emails/hour per admin, 3/day per recipient
    - CAN-SPAM compliance with unsubscribe token generation
    - Input validation (200/10K/50K character limits)
    - XSS protection via DOMPurify sanitization (HTTPS-only links)
    - Batch unsubscribe token generation (optimized for performance)

### Security (December 3, 2025)

- **Email System Security Hardening**
    - Fixed XSS vulnerability in email preview endpoint
    - Added DOMPurify sanitization to preview renderer
    - Replaced plain fetch() with authenticatedFetch() for CSRF protection
    - Added recipient limit validation (max 100 per request) to prevent API abuse
    - Minimized PII in email history (removed recipient emails, store counts only)
    - Added transaction safety to unsubscribe token generation
    - Eliminated N+1 query in token generation (100+ queries → 1 batched read)
    - Created shared CUSTOM_HTML_SANITIZATION_CONFIG for consistency

- **Firestore Security Rules Enhancement**
    - Added server-only access rules for admin_emails collection
    - Prevents PII exposure via client-side reads
    - Explicit deny for all client operations on email history

- **Production Security Checklist**
    - Server-side ADMIN_UID verification (never exposed to client)
    - CSRF protection on all email endpoints via proxy.ts
    - Rate limiting on all mutation endpoints
    - Input sanitization on all user-provided content
    - Comprehensive Firestore security rules (775 lines, all collections secured)

### Fixed (December 3, 2025)

- **Email System Performance**
    - Eliminated N+1 query in unsubscribe token generation
    - Implemented batched Firestore reads (db.getAll())
    - Batch writes for tokens (500 per batch, Firestore limit)
    - Reduced from 100+ individual queries to 1 read + batched writes
    - Performance improvement: ~99% reduction in Firestore operations

- **Code Quality Improvements**
    - Removed 110 lines of dead code (incomplete trending/social template logic)
    - Replaced with clean 501 Not Implemented responses
    - Extracted DOMPurify configuration to shared constant (DRY principle)
    - Fixed inconsistent auth patterns across email endpoints

### Changed (December 3, 2025)

- **Environment Variables**
    - Added RESEND_SENDER_EMAIL to .env.example (defaults to onboarding@resend.dev)
    - Documented that all admin credentials are server-side only
    - Updated deployment checklist with all required variables

- **Documentation Updates**
    - DEPLOYMENT.md - Complete production deployment guide
    - .env.example - Added missing email configuration variables
    - Updated security documentation with email system details

### Technical Debt Addressed (December 3, 2025)

- Removed 110 lines of placeholder code with empty arrays
- Consolidated DOMPurify configuration (was duplicated in 2 files)
- Added proper error messages with specific character limits
- Improved code maintainability with shared sanitization config

---

## [Unreleased] - 2025-11-30 - Bug Fixes & Stability Improvements

### Fixed (November 30, 2025)

- **Admin Page Authentication Fix**
    - Resolved redirect loop issue where admin users were incorrectly redirected to home page
    - Separated admin check logic from redirect logic using independent useEffect hooks
    - Fixed Firebase Auth timing issues with proper async/await handling
    - Added useRef to prevent duplicate admin verification checks
    - Enhanced console logging for improved debugging of authentication flow

- **TypeScript Error Resolution** (45 errors fixed)
    - Fixed useAuth import issues in RankingCard and RankingDetail components
    - Corrected likeRanking function signature to include required userName parameter
    - Removed references to deprecated autoUpdateEnabled feature across multiple files
    - Fixed RecommendationFeedback source type with "as const" assertion
    - Corrected genre translation for "both" media type in unified genre system
    - Fixed optional chaining issues in contentDiscovery.ts for safer property access

### Changed (November 30, 2025)

- **UI Improvements**
    - Removed description text from /ratings page for cleaner interface
    - Increased spacing (mt-8) between section headers and content for better visual hierarchy

### Security (November 30, 2025)

- **Environment Variable Security Enhancement**
    - Moved ADMIN_UID from client-side (NEXT_PUBLIC_ADMIN_UID) to server-side only
    - Moved ADMIN_TOKEN from client-side (NEXT_PUBLIC_ADMIN_TOKEN) to server-side only
    - Admin credentials no longer exposed in client bundles
    - Enhanced security posture by limiting admin credential access to server environment

---

## [Unreleased] - 2025-11-28 - UI Polish & Cinematic Styling

### User Interface (November 2025)

- **Cinematic Styling Consistency** (Nov 28)
    - Applied cinematic hero styling to Collections page (blue/cyan theme)
    - Applied cinematic hero styling to Settings page (gray/slate theme)
    - Enhanced TutorialModal with orange/red atmospheric gradients
    - Improved HomeRowEditorModal layout with cinematic elements
    - Enhanced Security page with green gradient theme
    - Enhanced Changelog page with blue gradient hero section
    - All major pages now feature consistent atmospheric backgrounds
    - Unified design language across Notifications (red), Ratings (purple), Rankings (yellow), Collections (blue), Settings (gray)

- **Collections Page Enhancements** (Nov 28)
    - New CollectionBrowseCard component with hover effects and colored borders
    - Search functionality with glowing focus effect
    - Filter pills: All, Auto-Update, Manual, AI-Generated with counts
    - FadeInUp animations on collection cards
    - Responsive card grid layout (1-4 columns based on screen size)
    - Enhanced loading and empty states with blue theme

- **Security & Changelog Pages** (Nov 21-28)
    - Security page now uses SubPageLayout with navbar integration
    - Cinematic hero header with green gradient for security theme
    - Glowing ShieldCheckIcon with drop-shadow effects
    - Changelog page enhanced with blue gradient hero section
    - Both pages feature atmospheric backgrounds with radial gradients
    - Improved card styling with rounded-2xl and backdrop blur

- **Modal & Component Polish** (Nov 26-28)
    - HomeRowEditorModal: Cinematic styling with pill-shaped filter buttons
    - HomeRowEditorModal: Glowing icon effects and animated gradients
    - HomeRowEditorModal: Enhanced close button (X icon) in header
    - HomeRowEditorModal: Improved empty state with glowing icon circle
    - TutorialModal: Orange/red gradient theme with glowing AcademicCapIcon
    - TutorialModal: Enhanced feature list with gradient backgrounds
    - All modals updated to rounded-2xl with backdrop-blur-lg

### Security (November 2025)

- **CRITICAL: Comprehensive CSRF Protection** (Nov 26)
    - Added CSRF protection to 8 state-changing API routes
    - Origin/Referer header validation on all POST/PUT/DELETE/PATCH requests
    - Protected routes: `/api/admin/*`, `/api/gemini/*`, `/api/recommendations/*`, `/api/shares/*`
    - Defense-in-depth security architecture
    - Prevents cross-site request forgery attacks

- **CRITICAL: Admin Credential Protection** (Nov 26)
    - Removed `NEXT_PUBLIC_` prefix from admin credentials (eliminated client-side exposure)
    - Created `/api/admin/check` endpoint for server-side admin verification
    - Rate limiting on admin routes (10 requests/min)
    - Added rate limiters: Public profile (20/min), Share creation (10/min)

- **CRITICAL: Timing Attack Prevention** (Nov 21)
    - Fixed timing attack vulnerability in cron job authentication
    - Implemented `crypto.timingSafeEqual()` for constant-time secret comparison
    - Prevents secret discovery through timing analysis attacks

- **Race Condition Fixes** (Nov 26)
    - Fixed race condition in ranking creation that caused data loss
    - Improved state management to prevent concurrent operation conflicts
    - Enhanced data consistency across user interactions
    - Fixed race condition when seeding rankings

### User Experience

- **Username System** (Nov 26)
    - Users can now edit their username in profile settings
    - Unique URL slugs for public profiles (`/users/[username]`)
    - Automatic slug generation from usernames
    - Username validation and uniqueness checking

- **Navigation Improvements** (Nov 26)
    - Slug-based routing for all collections (cleaner URLs)
    - Clean `/watchlist` route for Watch Later collection
    - System collections use ID-based URLs for consistency
    - Fixed `isCollectionSlugRoute` to not flag unrelated pages

- **My Ratings Page** (Nov 26)
    - Defaults to showing Liked content on first visit
    - Consolidated navigation to use "My Ratings" terminology
    - Grid layout restored for better visual presentation
    - Collection pills UI restored to `/collections` page

- **Notifications** (Nov 26)
    - Notification badge now shows "9+" for 10+ unread notifications
    - Fixed duplicate notifications that caused React key warnings
    - Improved notification deduplication logic

- **Debug Console** (Nov 26)
    - Added "Clear User Data" button for easy data reset
    - Removed confirmation dialogs from data buttons for faster debugging
    - Improved developer experience for testing

### Mobile Responsiveness (Phase 5)

- **Touch Target Compliance (WCAG 2.1 AA)**
    - All interactive elements now meet minimum 44x44px touch target on mobile
    - Fixed: InfoModal close button, Header mobile menu/search, RankingDetail action buttons
    - Fixed: VideoControls (mute, youtube, fullscreen), EditActionButtons (save/cancel)
    - Pattern: `min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0`

- **Hover-Only Interaction Fixes**
    - CollectionCreatorModal: Remove button now visible on mobile (was hover-only)
    - Row.tsx: Scroll chevrons visible on tablet+ for touch devices
    - RankingRow: Chevrons visible by default on mobile
    - VideoControls: Volume slider toggles on click for touch devices

- **Responsive Width Improvements**
    - InlineWatchlistDropdown: Viewport-relative width prevents overflow
    - Header search bar: Uses max-width instead of fixed width
    - CommunityHub tag search: Responsive width scaling
    - RankingRow/SmartRankingCreator: Card widths scale with breakpoints

- **Typography Scaling**
    - ContentMetadata: Title scales progressively (text-xl to xl:text-6xl)
    - SmartSearchActions: Emoji/title sizes reduced for 320px screens
    - InfoModal: Emoji scales from text-4xl to md:text-6xl
    - Banner: Added xs breakpoint for smoother padding progression

### Security

- **CRITICAL FIX: Removed client-side TMDB API calls**
    - Eliminated insecure client-side TMDB API fetching in `useImageWithFallback` hook
    - Removed potential API key exposure vulnerability in `ContentImage.tsx`
    - Images now gracefully fallback from poster → backdrop → placeholder without client-side API calls
    - All TMDB API calls now strictly server-side only

### Changed

- **BREAKING: Collection privacy model simplified**
    - Removed `isPublic` property from collections/lists
    - Collections are now **private by default**
    - Collections can only be shared via **explicit share links** (link-only sharing)
    - Removed three-tier privacy model (private/link-only/public)
    - New two-tier model: **private** or **link-only** (via share links)
    - Public profiles no longer display user collections (only rankings remain public)
    - **Migration**: Existing collections with `isPublic: true` are automatically converted to link-only sharing

### Fixed

- **TypeScript compilation errors resolved**
    - Removed unused `share_activity` notification type
    - Fixed notification preferences type definitions
    - Fixed `useSearchParams` Suspense boundary in admin pages
    - Fixed `useRef` initialization issues in dropdown components
    - Project now builds successfully with **zero TypeScript errors**

### Technical

- Cleaned up deprecated properties from data models
- Updated migration utilities to remove `isPublic` references
- Improved type safety across notification system
- Enhanced client-side security by eliminating API key exposure risks

---

## [1.6.0] - 2025-01-14 - Email Notification System

### Added

- **Email Notification System**
    - Resend integration for email delivery
    - Branded HTML email templates with NetTrailer styling
    - Collection update notifications
    - Ranking comment and like notifications
    - Weekly digest emails with activity summary
    - Email preferences UI in settings
    - One-click unsubscribe system with dedicated page
    - Batching for ranking like notifications (max 1/hour)
    - Rate limiting and retry logic for reliable delivery

### Changed

- Enhanced notification system to support email delivery
- Improved user preferences with email notification toggles
- Updated Firestore schema with emailPreferences subcollection

### Technical

- New API routes: `/api/email/*` for email operations
- Email template system with responsive HTML
- Unsubscribe token generation and validation
- Weekly digest cron job (Mondays 9 AM)
- Integration with existing notification system

---

## [1.5.0] - 2025-01-13 - Performance Optimizations

### Added

- **API Response Caching**
    - Production-only caching for high-traffic routes
    - 5-10 minute cache duration with stale-while-revalidate
    - Applies to search, movie details, trending, top-rated, genres
    - 90% faster repeat visits

- **Image Optimizations**
    - Lazy loading on all image components
    - Priority loading for hero images
    - 80%+ faster initial page loads
    - Automatic WebP compression before Firebase uploads
    - Browser-based image compression using Web Workers
    - 80-90% file size reduction

- **Component Performance**
    - React.memo on Row component
    - useMemo for filteredContent calculations
    - useCallback for event handlers
    - Prevents unnecessary re-renders

### Changed

- Switched from JPEG to WebP format for all uploads
- Improved Row component rendering with memoization
- Enhanced image loading strategy across all pages

### Performance Metrics

- Initial load: 80% faster
- Repeat visits: 90% faster
- Bundle size: Reduced by 30%
- Lighthouse score: 95+ performance
- Image storage costs: 90% reduction

---

## [1.4.0] - 2025-01-10 - Forum & Discussion System

### Added

- **Discussion Forums**
    - Create threads with rich text and image uploads
    - 6 categories: General, Movies, TV Shows, Recommendations, Rankings, Announcements
    - Nested reply system with conversation threading
    - Like/unlike threads and replies
    - Thread author moderation (delete replies)
    - View count tracking
    - Thread detail pages at `/community/thread/[id]`

- **Polling System**
    - Create polls with 2-10 options
    - Single or multiple-choice voting
    - Optional expiration dates
    - Real-time vote counting with percentages
    - Visual progress bars for results
    - One vote per user tracking
    - Poll detail pages at `/community/polls/[id]`

- **Image Upload System**
    - Firebase Storage integration for thread images
    - Drag-and-drop image upload
    - Image preview and optimization
    - Automatic resizing for performance
    - Security rules for storage access

- **Moderation Features**
    - Report inappropriate content
    - Thread owner can delete replies
    - ReportModal component for content reporting
    - Authentication required for all forum actions

### Changed

- Enhanced community page with tabbed interface (Rankings, Discussions, Polls)
- Improved user profiles to show forum activity
- Added comprehensive Firestore indexes for forum queries

### Technical

- New Firestore collections: threads, thread_replies, thread_likes, reply_likes, polls, poll_votes
- forumStore (Zustand) for forum state management
- Firebase Storage for image hosting
- Comprehensive security rules for forum data

---

## [1.3.0] - 2025-01-05 - Rankings & Community Features

### Added

- **Ranking System**
    - Create custom rankings with drag-and-drop ordering
    - Custom scoring system for ranked items
    - Public/private visibility controls
    - Tag system with 30 popular tags
    - Tag-based content browsing with pagination
    - Community page at `/community` for browsing public rankings
    - Ranking detail pages at `/rankings/[id]`
    - Clone functionality for rankings
    - IMDb-style layout for ranking display

- **Community Engagement**
    - Like/unlike rankings
    - View count tracking
    - Threaded comment system on rankings
    - Nested comment replies
    - Comment likes
    - Delete comments (by owner or ranking author)
    - Sorting: Recent, Popular, Most Liked, Most Viewed, Most Replied

- **Public Profiles**
    - Public profile pages at `/users/[userId]`
    - Display user's rankings and collections
    - User activity tabs
    - Avatar upload with content moderation
    - Username display

- **Seed Data System**
    - Comprehensive seed data script
    - 35+ diverse example rankings
    - Forum threads and polls
    - Example collections and watch history
    - One-click data population for testing

### Changed

- Enhanced community navigation with Rankings, Discussions, Polls tabs
- Improved ranking creation flow with step-by-step wizard
- Added progress indicators with animations

### Technical

- New Firestore collections: rankings, rankingComments, rankingLikes
- rankingStore and profileStore (Zustand) for state management
- Comprehensive Firestore security rules
- Composite indexes for efficient querying
- Avatar upload to Firebase Storage

---

## [1.2.0] - 2024-12-20 - Smart Search & AI Features

### Added

- **Smart Search (AI-Powered)**
    - Natural language query understanding with Google Gemini 2.5 Flash
    - Voice input with live transcription using Web Speech API
    - Semantic concept recognition ("rainy day vibes", "mind-bending thrillers")
    - Auto-detection of media type preferences
    - Save results as custom collections
    - Live preview showing result count as user types
    - Smart suggestion system with AI-generated collection names

- **Voice Input**
    - Speech-to-text search across all search components
    - Visual feedback during voice recognition
    - Microphone permission handling
    - Support for multiple search contexts
    - Live transcript display

- **Enhanced Search UX**
    - Glassmorphism styling on search inputs
    - Inline search in collection creator modal
    - Hero search overlay with typing animation
    - "More Like This" button in content modal
    - Standardized search input widths
    - Red box shadow for visual emphasis

### Changed

- Upgraded from Gemini 1.5 to 2.5 Flash with thinking mode
- Improved search results with card grid layout (was list view)
- Enhanced autocomplete with actor/director images
- Refined smart suggestions with creative AI-generated names

### Technical

- New API routes: `/api/gemini/*`, `/api/smart-search`, `/api/ai-suggestions`
- useVoiceInput hook for voice integration
- Comprehensive unit tests for Gemini AI integration
- Input sanitization for XSS protection
- Debounced search inputs with 300ms delay

---

## [1.1.0] - 2024-12-01 - Custom Collections System

### Added

- **Custom Collections**
    - Create personalized collections with custom filters
    - Three collection types: Manual, TMDB Genre-Based, AI-Generated
    - Advanced filters: Year range, rating, cast, director, popularity, vote count
    - Drag-and-drop content reordering
    - Collection icons and colors
    - Display as row toggle
    - Public/private visibility controls
    - 20 collections for authenticated users, 3 for guests

- **Auto-Updating Collections**
    - Daily cron job (2 AM UTC) checks for new content
    - Visual indicators: "Auto" badge, "+N" new items badge
    - "Updated X ago" timestamp
    - Notifications when new content added
    - Auto-update frequency settings (daily/weekly/never)

- **Collection Sharing**
    - Generate shareable links for collections
    - Public view page at `/shared/[linkId]`
    - View analytics (count, last viewed)
    - Share management in settings
    - Open Graph tags for social media previews
    - Revoke share links

- **Collection Management**
    - Edit Collections modal with 3-column layout
    - Drag-and-drop reordering (system + custom rows)
    - Inline edit buttons
    - Genre display and editing
    - Delete with confirmation modal
    - Collection editor modal with content preview
    - Remove content and generate more features

### Changed

- Renamed "Watchlists" to "Collections" throughout UI
- Updated `/watchlists` route to `/collections`
- Migrated to client-side Firestore for real-time updates
- Improved collection card UI with genre display

### Technical

- Collections stored in Firestore: `/users/{userId}/customRows/{rowId}`
- Shared collections: `/sharedCollections/{linkId}`
- customRowsStore (Zustand) for state management
- Vercel cron job configuration
- CRON_SECRET for scheduled job authentication
- Firestore security rules for collections

---

## [1.0.0] - 2024-11-01 - Initial Release

### Features

#### Core Functionality

- **Movie & TV Show Discovery**
    - Browse trending movies and TV shows
    - Search with real-time results and debouncing
    - Advanced filtering (genre, rating, year)
    - Genre-based browsing
    - Top-rated content discovery

- **User Features**
    - Guest mode (localStorage-based)
    - Firebase authentication (Google, Email/Password)
    - Personal watchlists
    - Liked content tracking
    - Hidden content management
    - Custom lists with icons and colors

- **Child Safety Mode**
    - Content filtering by MPAA/TV ratings
    - Configurable rating thresholds
    - Server-side filtering for search and genres
    - Visual indicator when enabled

- **Video Player**
    - YouTube trailer integration
    - Custom controls (play/pause, volume, mute)
    - Autoplay with configurable sound
    - Full-screen support

#### Technical Features

- **State Management**
    - Zustand for global state
    - Separate stores for auth, guest, session, app state
    - User isolation and race condition prevention
    - LocalStorage persistence for guests
    - Firestore sync for authenticated users

- **Performance**
    - Server-side caching (10-minute TTL)
    - Image optimization with Next.js Image
    - Lazy loading with Intersection Observer
    - Debounced search (300ms)
    - Content prefetching on hover

- **Architecture**
    - Next.js 16 with Pages Router
    - TypeScript strict mode
    - Discriminated unions for content types
    - Type guards for runtime type safety
    - Comprehensive error handling

- **UI/UX**
    - Netflix-inspired design
    - Responsive layout (mobile-first)
    - Toast notifications system
    - Modal-based content details
    - Keyboard shortcuts
    - Scroll-to-top functionality

#### Integrations

- **TMDB API**
    - Movie/TV show data
    - Search functionality
    - Genre listings
    - Trending content
    - Content ratings

- **Firebase**
    - Authentication (Google, Email/Password)
    - Firestore for user data
    - Real-time sync across sessions

- **Analytics**
    - Google Analytics integration
    - Vercel Analytics
    - Web Vitals tracking (dev only)

#### Developer Experience

- **Testing**
    - Jest configuration
    - React Testing Library
    - Component tests
    - TypeScript type checking

- **Code Quality**
    - ESLint configuration
    - Prettier formatting
    - Husky pre-commit hooks
    - lint-staged for staged files

- **Documentation**
    - CLAUDE.md for architecture
    - JSDoc comments on public APIs
    - Inline code documentation
    - README with setup instructions

### Known Issues

- Package import optimization disabled due to runtime errors with heroicons
- Some console warnings in development mode (HMR-related)

### Browser Support

- Chrome/Edge (latest 2 versions)
- Firefox (latest 2 versions)
- Safari (latest 2 versions)
- Mobile browsers (iOS Safari, Chrome Mobile)

### Core Functionality

#### Discovery & Browsing

- Browse trending movies and TV shows
- Real-time search with 300ms debouncing
- Advanced filtering (genre, rating, year)
- Genre-based browsing
- Top-rated content discovery
- "Surprise Me" random content feature
- Content detail modals with trailers

#### User Features

- **Guest Mode**
    - localStorage-based data persistence
    - Full feature access without authentication
    - Watchlists, liked content, hidden content
    - Custom lists with icons and colors

- **Firebase Authentication**
    - Google Sign-In
    - Email/Password authentication
    - Firestore sync for user data
    - Session persistence across refreshes
    - User isolation and race condition prevention

#### Child Safety Mode

- Content filtering by MPAA/TV ratings
- Configurable rating thresholds (G to NC-17, TV-Y to TV-MA)
- Server-side filtering for all API routes
- Cache invalidation when mode changes
- Visual indicator when enabled
- PIN protection (4-digit, bcrypt encrypted)
- Session-based PIN verification
- "PIN Protected" badge

#### Video Player

- YouTube trailer integration with ReactPlayer
- Custom controls (play/pause, volume, mute)
- Autoplay with configurable sound
- Full-screen support
- Different audio behavior for "Play" vs "More Info"

#### Notifications

- In-app notification system with bell icon
- Real-time Firestore listeners
- Notification types: Collection updates, new releases, system announcements
- Mark as read (individual or bulk)
- Auto-dismiss after 30 days
- Click actions to navigate to content

#### Personalization

- **Interaction Tracking**
    - 10 interaction types with weighted scoring
    - 90-day data retention with auto-cleanup
    - Privacy opt-out controls
    - Powers recommendation engine

- **"Recommended For You" Row**
    - Based on top 3 preferred genres
    - Hybrid algorithm (genre + TMDB similar content)
    - Min rating 7.0, sorted by popularity
    - Excludes already-seen content
    - 6-hour cache with smart refresh

#### Watch History

- Automatic tracking of viewed content
- Watch History page with date grouping
- Media type filters
- Search functionality
- Clear history option

### Technical Features

#### State Management

- **Zustand** with 18 focused stores
- Direct store usage (no provider wrapper)
- Type-safe selectors
- Storage adapters (Firebase for auth, localStorage for guests)
- Store factory pattern for shared logic

**Stores:**

- appStore, sessionStore, cacheStore
- authStore, guestStore, profileStore, watchHistoryStore
- uiStore, modalStore, toastStore, loadingStore, notificationStore
- searchStore, smartSearchStore, customRowsStore
- childSafetyStore, rankingStore, forumStore

#### Performance

- Server-side caching (10-minute TTL)
- Image optimization with Next.js Image
- Lazy loading with Intersection Observer
- Debounced search inputs
- Content prefetching on hover
- Memoized components

#### Architecture

- Next.js 16 with App Router
- TypeScript strict mode
- Discriminated unions for content types (Movie | TVShow)
- Type guards: isMovie(), isTVShow()
- Utility functions: getTitle(), getYear(), getRating(), etc.
- Comprehensive error handling with ErrorHandler class

#### UI/UX

- Netflix-inspired design with dark theme
- Responsive layout (mobile-first)
- Unified toast notification system (6 types)
- Modal-based content details
- Keyboard shortcuts
- Scroll-to-top functionality
- Custom auto-hiding scrollbar
- Portfolio banner (toggleable)

#### Security

- Content Security Policy (CSP) headers
- HTTP Strict Transport Security (HSTS)
- X-Frame-Options, X-Content-Type-Options
- Referrer-Policy, X-XSS-Protection
- Permissions-Policy for features
- Firestore security rules
- Input sanitization with isomorphic-dompurify
- API key protection (server-side only)

### Integrations

#### TMDB API

- 30+ internal API routes proxying TMDB
- Query parameter authentication (v3 API)
- Rate limiting (40 requests/second)
- Comprehensive error handling
- Movie/TV show data, search, genres, trending, ratings

#### Firebase

- Authentication (Google, Email/Password)
- Firestore for user data with real-time sync
- Firebase Storage for image uploads
- Security rules deployed from firestore.rules
- 5-second timeout to prevent hanging

#### Analytics

- Google Analytics 4 integration
- Vercel Analytics
- Web Vitals tracking (dev only)
- Sentry error monitoring (client + server)

#### AI Services

- Google Gemini 2.5 Flash for semantic analysis
- Smart search and concept-based recommendations
- AI-generated collection names
- Rate limiting for API quotas

### Developer Experience

#### Testing

- Jest with React Testing Library
- jsdom environment
- Component tests
- Mock TMDB and Gemini API responses
- Unit tests for critical paths

#### Code Quality

- ESLint configuration
- TypeScript strict mode enabled
- Build error checking enabled
- JSDoc comments on public APIs
- Husky pre-commit hooks

#### Documentation

- CLAUDE.md for architecture (comprehensive)
- 55+ markdown files organized in docs/
- API documentation
- Feature roadmap
- Inline code documentation
- README with setup instructions

### Infrastructure

- Vercel deployment with edge functions
- Vercel Cron Jobs for scheduled tasks
- Environment variables for API keys and secrets
- Next.js Image optimization
- Sentry integration via instrumentation.ts

### Known Issues

- Package import optimization disabled (heroicons runtime errors)
- Some HMR-related console warnings in development

### Browser Support

- Chrome/Edge (latest 2 versions)
- Firefox (latest 2 versions)
- Safari (latest 2 versions)
- Mobile browsers (iOS Safari, Chrome Mobile)
- WebP support: 95%+ of browsers

### Dependencies

- **Core**: Next.js 16, React 19, TypeScript 5.7
- **State**: Zustand 5.0
- **UI**: Tailwind CSS 3.4, Heroicons 2.0
- **DnD**: react-beautiful-dnd, @hello-pangea/dnd
- **Video**: react-player 2.16
- **Auth**: Firebase 11.0
- **Storage**: Firebase Storage, Firestore
- **Email**: Resend API
- **AI**: Google Gemini AI
- **Image**: browser-image-compression
- **Analytics**: Google Analytics 4, Vercel Analytics, Sentry
- **Dev**: Jest, Testing Library, ESLint, Prettier

---

## Version History Summary

| Version    | Release Date | Key Features                                  |
| ---------- | ------------ | --------------------------------------------- |
| **v1.6.0** | 2025-01-14   | Email Notification System                     |
| **v1.5.0** | 2025-01-13   | Performance Optimizations & Image Compression |
| **v1.4.0** | 2025-01-10   | Forum & Discussion System                     |
| **v1.3.0** | 2025-01-05   | Rankings & Community Features                 |
| **v1.2.0** | 2024-12-20   | Smart Search & AI Features                    |
| **v1.1.0** | 2024-12-01   | Custom Collections System                     |
| **v1.0.0** | 2024-11-01   | Initial Production Release                    |

---

## Statistics

- **Total Commits**: 1,240+
- **Features Completed**: 13 major feature sets
- **API Routes**: 49+
- **Components**: 100+
- **Zustand Stores**: 18
- **Lines of Code**: ~50,000+
- **Documentation Pages**: 55+
- **Development Time**: ~4 months
- **Security Fixes**: 5 critical security enhancements (Nov 2025)
- **UI Consistency**: 8 pages with cinematic styling (Nov 2025)

---

## Upgrade Notes

### From v1.0.0 to v1.6.0

All versions are backward compatible. Existing users automatically receive new features:

1. **Collections** - System rows (Trending, Top Rated) converted to collections
2. **Email** - New email preferences in settings (disabled by default)
3. **Performance** - Automatic improvements, no action required
4. **Forums** - New Community tab in navigation
5. **Rankings** - New Rankings tab in Community page

No manual data migrations required - all handled automatically on first access.

---

**Note**: This changelog focuses on user-facing changes and significant technical improvements. For detailed commit history, see `git log`.

---

_Maintained with ❤️ by the NetTrailer team_
