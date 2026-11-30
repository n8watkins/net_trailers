# Gemini API usage

A short reference for how NetTrailers calls Google Gemini.
The code is the authority; every claim here names the file that makes it true.
For the money side see `docs/costs-and-limits.md`.

## Key and models

- The key is `GEMINI_API_KEY`, server-side only (never `NEXT_PUBLIC_*`).
  It goes in the `x-goog-api-key` header, not in the URL (`lib/geminiRouter.ts`).
- Every live call goes through `routeGeminiRequest` in `lib/geminiRouter.ts`.
  It tries `gemini-3.5-flash-lite` first and `gemini-3.1-flash-lite` as the backup.
- The backup is tried when the first model is rate limited, overloaded (HTTP 5xx) or unreachable.
  A rejected key or a bad request is never retried on another model.
- When both models are rate limited, the router waits 7 seconds and tries both once more.
  If they are still limited it returns "The system is temporarily busy due to rate limits."
- `GET /api/health/ai` makes one tiny real call (cached for 45 minutes) and answers `ok` or a reason code, so a dead key is noticed (`lib/aiHealth.ts`).

## Routes that call Gemini

| Route                                | Who may call it      | What it sends to Gemini                                                                                     | Temperature    | Max output tokens |
| ------------------------------------ | -------------------- | ----------------------------------------------------------------------------------------------------------- | -------------- | ----------------- |
| `POST /api/gemini/analyze`           | anyone, guests too   | The mood text and media type; asks for genres, a year range, the media type and recommended titles          | 0.3            | 1000              |
| `POST /api/smart-suggestions`        | anyone               | The same analysis, then a second short call that asks for one creative row name                             | 0.3, then 0.95 | 1000, then 50     |
| `POST /api/ai-suggestions`           | anyone               | The query and, for follow-ups, the conversation and the titles already shown; asks for JSON                 | 0.4            | 4000              |
| `POST /api/generate-ranking-content` | signed in (withAuth) | The query and the ids to leave out                                                                          | 0.4            | 4000              |
| `POST /api/generate-collection-name` | signed in (withAuth) | The collection's genres, genre logic (AND or OR) and media type, to name it                                 | 0.9            | 5000              |
| `POST /api/recommendations/for-you`  | anyone               | Up to 8 titles the visitor loves plus about 30 TMDB candidates; asks Gemini to rank them with a reason each | 0.4            | 2000              |

The analysis prompt is built in `lib/gemini/analyzeText.ts`, and the "For you" prompt in `lib/forYou.ts`.

Notes:

- `POST /api/smart-suggestions/preview` does not call Gemini.
  It fetches TMDB titles for suggestions already made, and has its own request limit (60 per minute by default, `SMART_PREVIEW_MAX_REQUESTS` and `SMART_PREVIEW_WINDOW_MS`).
- The second call in `/api/smart-suggestions` (the row name) belongs to the same quota unit as the analysis.
- `/api/ai-suggestions` asks for `application/json` output (`responseMimeType`).
- The "For you" ranking is cached in the database for a day per taste profile, so a repeat costs nothing (`lib/forYou.ts`).
- The example moods (`public/example-moods`, `constants/exampleMoods.ts`) are saved results.
  They never call Gemini or touch the quota, and `scripts/generate-example-moods.ts` rebuilds them from TMDB alone.

## Quota

- Every live AI request spends one unit from two daily counters in the `ai_usage` table: the visitor's own and a site-wide one.
  They reset at 00:00 UTC (`lib/aiQuota.ts`).
- Defaults are 10 per visitor and 300 for the whole site.
  `AI_DAILY_LIMIT_PER_VISITOR` and `AI_DAILY_LIMIT_GLOBAL` change them.
- A signed-in visitor is counted by user id.
  A guest is counted by a salted hash of the client IP that Cloudflare sets in `CF-Connecting-IP`; without that header all guests share one counter (`lib/aiVisitor.ts`).
- The counters live in the database, so they hold across Worker instances and deploys.
- A unit is spent before the Gemini call and given back when the provider fails (bad key, outage), so nobody is charged for an empty answer.
- `GET /api/ai/quota` shows the visitor's remaining count without spending anything.

## When Gemini is not available

- Over the quota, the routes answer 429 with a message that points to the example moods (`quotaExhaustedMessage` in `lib/aiQuota.ts`).
- With no key, or when the provider fails, `/api/ai-suggestions` and `/api/gemini/analyze` answer 503, and the page offers ordinary search.
- `/api/smart-suggestions` and the "For you" picks do not fail.
  They return TMDB-only results, and `/api/smart-suggestions` adds a field `ai` that says `used`, `limit` or `unavailable`.

## Input sanitising

- `utils/inputSanitization.ts` trims the text, removes control characters, collapses whitespace and enforces a length range.
  Text outside the range is refused with 400.
- `/api/gemini/analyze`, `/api/ai-suggestions` and `/api/generate-ranking-content` accept 1 to 500 characters, and `/api/smart-suggestions` 5 to 500.
- This guards against control characters and oversized prompts.
  It does not make a prompt injection impossible, so no reply is ever run as an instruction.
- `/api/generate-collection-name` takes genres, a genre logic and a media type rather than free text, and checks their shape instead.

## Changing a model or a limit

- Models: edit `DEFAULT_MODEL_PRIORITY` in `lib/geminiRouter.ts`.
- Quota: set the two environment variables above, or change the defaults in `lib/aiQuota.ts`.
- Per-route temperature and token limits are literals next to each `routeGeminiRequest` call.
