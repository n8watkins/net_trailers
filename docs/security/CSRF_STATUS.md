# CSRF Protection Status

**Last checked against the code:** November 30, 2026
**Status:** All known CSRF vulnerabilities remediated; the November 2025 fixes are recorded in `SECURITY_CHANGELOG.md`

---

## Current Architecture

```
Incoming Request to /api/*
          │
          ▼
┌─────────────────────────────────────┐
│           proxy.ts                   │
│  (Next.js 16+ global middleware)     │
├─────────────────────────────────────┤
│ Is /api/cron/* or /api/internal/*?  │
│   YES → Require CRON_SECRET         │
│   NO  → Continue to CSRF check      │
├─────────────────────────────────────┤
│ Is safe method (GET/HEAD/OPTIONS)?  │
│   YES → Pass through                │
│   NO  → Validate Origin/Referer     │
├─────────────────────────────────────┤
│ Additional checks:                   │
│   • Request body size limits        │
│   • Content-Type validation         │
└─────────────────────────────────────┘
```

---

## Protection Layers

### Layer 1: Global Proxy (`proxy.ts`)

All `/api/*` requests pass through the proxy which:

- **Validates Origin/Referer** on POST/PUT/DELETE/PATCH requests
- **Requires CRON_SECRET** for `/api/cron/*` and `/api/internal/*` routes (all HTTP methods)
- **Enforces size limits** (500 KB JSON, 1 MB other, 5 MB plus the multipart envelope for image uploads), counting the bytes as they are read so a chunked body is limited too
- **Validates Content-Type** for POST/PUT/PATCH

### Layer 2: Origin Validation (`lib/csrfProtection.ts`)

- **Exact origin matching** using `new URL().origin`
- **Allows the request's own origin** and `NEXT_PUBLIC_APP_URL` (plus the localhost dev servers under `next dev`)
- **Prevents subdomain attacks** (`https://app.attacker.com` blocked)
- **Prevents prefix attacks** (`https://allowed.com.evil.com` blocked)
- **Rejects null origin** (file:// form submissions)

### Layer 3: Server Action Protection

Server actions bypass `proxy.ts`, so they must call `validateServerActionOrigin()`:

```typescript
// lib/actions/childSafety.ts
export async function syncChildSafetyAction(): Promise<boolean> {
    const headersList = await headers()
    if (!validateServerActionOrigin(headersList)) {
        throw new Error('CSRF validation failed')
    }
    return syncChildSafetyCookie()
}
```

### Layer 4: Automated Guards

| Test File                                     | Purpose                                  |
| --------------------------------------------- | ---------------------------------------- |
| `__tests__/lib/csrfProtection.test.ts`        | Origin validation, CSRF application      |
| `__tests__/proxy.test.ts`                     | Proxy middleware, cron auth, size limits |
| `__tests__/security/serverActionCsrf.test.ts` | Lint guard for server actions            |
| `__tests__/security/routeHandlerCsrf.test.ts` | Route handler location guard             |

---

## Key Files

| File                         | Purpose                                       |
| ---------------------------- | --------------------------------------------- |
| `proxy.ts`                   | Global CSRF enforcement for `/api/*`          |
| `lib/csrfProtection.ts`      | Origin validation logic, server action helper |
| `lib/actions/childSafety.ts` | Example server action with CSRF protection    |

---

## Route Protection Summary

Routes are protected by CSRF in `proxy.ts` first, then by their own check.
Do not copy a route list into this file; find the routes with a search:

- **Signed-in routes** use `withAuth()` (`lib/auth-middleware.ts`), which takes the user id from the Auth.js session cookie: `grep -rl withAuth app/api`.
- **Admin routes** under `app/api/admin/` check the admin session (`requireAdmin`, or `validateAdminRequest` in a few older routes), where the admin is an account whose sign-in email is in `ADMIN_EMAILS` (`lib/admin.ts`).
- **Cron and internal routes** (`/api/cron/*`, `/api/internal/*`) need `CRON_SECRET` and an admin session is not enough (`lib/cronAuth.ts`).
  The three crons are `update-trending`, `refresh-collection-cache` and `social-digest`.
- **Public POST routes** (no sign-in) still pass the Origin/Referer check, and carry their own limits or tokens: for example `/api/gemini/analyze`, `/api/smart-suggestions` and `/api/ai-suggestions` spend the daily AI quota (`lib/aiQuota.ts`), `/api/email/unsubscribe` checks a token, and the sign-in form is behind Turnstile (`lib/turnstile.ts`).

---

## Verification

```bash
# Run all CSRF tests
npm test -- --testPathPatterns="csrf|proxy|serverAction|routeHandler"

# Verify no eyJ bypass exists
grep -n "eyJ" lib/csrfProtection.ts
# Expected: No matches

# Verify exact origin matching
grep -n "parseOrigin" lib/csrfProtection.ts
# Expected: Function definition and usage

# Verify cron routes require CRON_SECRET
grep -n "hasCronSecret" proxy.ts
# Expected: Validation in proxy function
```

---

## Adding New Routes

### For API Routes (`app/api/**/route.ts`)

1. Place under `app/api/` to get automatic CSRF protection
2. Use `withAuth()` if authentication required
3. No manual CSRF code needed - proxy handles it

### For Server Actions (`'use server'` files)

1. Import `validateServerActionOrigin` from `lib/csrfProtection`
2. Call validation at the start of state-changing functions:

```typescript
'use server'
import { headers } from 'next/headers'
import { validateServerActionOrigin } from '@/lib/csrfProtection'

export async function myAction(data: any) {
    const headersList = await headers()
    if (!validateServerActionOrigin(headersList)) {
        throw new Error('CSRF validation failed')
    }
    // ... action logic
}
```

---

## Related Documentation

- `SECURITY_CHANGELOG.md` - Evolution of security fixes
- `CRON_SECRET_SCOPE.md` - CRON_SECRET usage guidelines
