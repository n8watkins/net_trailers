# Costs and limits

What limits NetTrailers has today, where they are set, and what they protect.
The code is the authority; the file named next to each limit is where to change it.
The Firebase-era cost breakdown that used to follow this section is in `docs/archive/docs/costs-and-limits-firebase-era.md`; its Firestore figures no longer apply.

## Accounts

There is no cap on the number of accounts.
Until 2026-11-10 the `signIn` callback in `auth.ts` refused brand-new signups once the `user` table held 50 rows.
It was a cost guard from the Firebase era, and a cheap way to stop a bot from creating thousands of accounts.
It also had a side effect: once full, the sign-in form told anyone whether an address already had an account.

The costs that grow with accounts are guarded another way:

- **Database (Turso):** an account is a few rows (user, profile, preferences, collections).
  Check the current plan allowances on turso.tech; the app has no per-account storage cap.
- **Email:** the email gate caps the whole site, however many accounts exist (below).
- **AI (Gemini):** capped per visitor and site-wide per day, not per account (below).
- **Bots:** Turnstile on the sign-in form (`lib/turnstile.ts`) stops scripted requests for sign-in links before any limit is spent or any email is sent.

## Limits in code

| Limit                                    | Default                                       | Environment variable                                    | Where                                        |
| ---------------------------------------- | --------------------------------------------- | ------------------------------------------------------- | -------------------------------------------- |
| Live AI calls per visitor per day        | 10                                            | `AI_DAILY_LIMIT_PER_VISITOR`                            | `lib/aiQuota.ts`                             |
| Live AI calls site-wide per day          | 300                                           | `AI_DAILY_LIMIT_GLOBAL`                                 | `lib/aiQuota.ts`                             |
| Emails site-wide per day                 | 200                                           | `EMAIL_DAILY_CAP`                                       | `lib/email/gate.ts`                          |
| Emails site-wide per month               | 2,000                                         | `EMAIL_MONTHLY_CAP`                                     | `lib/email/gate.ts`                          |
| Sign-in links per address per day        | 5                                             | `EMAIL_SIGNIN_PER_ADDRESS_DAILY`                        | `lib/email/signInLimits.ts`                  |
| Sign-in links per IP per day             | 20                                            | `EMAIL_SIGNIN_PER_IP_DAILY`                             | `lib/email/signInLimits.ts`                  |
| Forum reply emails per sender per day    | 10                                            | `EMAIL_FORUM_PER_SENDER_DAILY`                          | `lib/email/forumReply.ts`                    |
| Forum reply emails per recipient per day | 5                                             | `EMAIL_FORUM_PER_RECIPIENT_DAILY`                       | `lib/email/forumReply.ts`                    |
| Admin emails per admin per hour          | 100                                           | none (set in code)                                      | `app/api/admin/email/send/route.ts`          |
| Admin emails per recipient per day       | 3                                             | none (set in code)                                      | `app/api/admin/email/send/route.ts`          |
| Smart-search preview requests            | 60 per minute                                 | `SMART_PREVIEW_MAX_REQUESTS`, `SMART_PREVIEW_WINDOW_MS` | `app/api/smart-suggestions/preview/route.ts` |
| Request body size                        | 1 MB, 500 KB for JSON, uploads 5 MB and a bit | none (set in code)                                      | `proxy.ts`                                   |

How they work:

- Every email, whatever sends it, passes the email gate (`lib/email/gate.ts`).
  It spends one unit from the site-wide daily and monthly counters and from any per-caller limits, and refuses the send when one is used up.
- Cloudflare Email Service includes 3,000 emails a month, shared by every project on the account, then charges $0.35 per 1,000 (see `DEPLOYMENT.md`).
  The 2,000 a month site cap keeps this app below that on its own.
- The counters are rows in Turso (`lib/durableLimit.ts`, and the `ai_usage` table for the AI quota), so they hold across Worker instances and deploys.
  Counters for people (addresses, IPs) are stored only as salted hashes.
- An unset or invalid environment variable falls back to the default.
- The AI quota resets at 00:00 UTC; see `docs/gemini-api-usage.md` for what spends it.

## Scheduled jobs

Three Cron Triggers run weekly at 02:00 UTC (`wrangler.jsonc`, `worker/crons.ts`): the trending digest on Monday, the collection cache refresh on Sunday and the social digest on Wednesday.
The digest emails go through the email gate like any other, so they stop at the caps above.
Notifications themselves are database rows; the browser checks for new ones every 2 minutes, backing off to 10, and not at all while the tab is hidden (`utils/notifications.ts`).

## Changing a limit

- For the deployed site, set the variable in `wrangler.jsonc` (`vars`) and deploy.
- For a local run, put it in `.env.local`; `.env.example` lists each one with its default.
