/**
 * /api/child-safety/pin
 *
 * All operations require authentication. The userId always comes from the
 * Auth.js session - clients cannot target another user's PIN.
 *
 * Supported:
 *   GET    /api/child-safety/pin           - hasPIN status (never returns the hash).
 *   POST   /api/child-safety/pin           - Set a PIN when the account has none
 *                                           (409 otherwise; use action=change).
 *                                           Body: { pin: string }
 *   POST   /api/child-safety/pin?action=verify - Verify a PIN.
 *                                           Body: { pin: string }
 *   POST   /api/child-safety/pin?action=change - Change PIN (requires current + new).
 *                                           Body: { currentPin: string, newPin: string }
 *   DELETE /api/child-safety/pin           - Remove PIN (requires current PIN).
 *                                           Body: { pin: string }
 *
 * bcryptjs runs entirely server-side in this route (and in db/queries/childSafety.ts).
 * The hash is never returned in any response.
 *
 * Rate limiting: every attempt is spent per userId in the database
 * (lib/durableLimit.ts) before the PIN is compared, so parallel guesses cannot
 * share a stale count and the count holds across Worker isolates and deploys.
 * After 5 attempts without a correct PIN, verify, change and remove are refused
 * until the current 5-minute window ends; a correct PIN resets the count.
 *
 * A correct PIN on verify also records a one-time unlock: while the account
 * has a PIN, Child Safety Mode can only be turned off by the save that follows
 * it (lib/childSafetyLock.ts).
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { getPINStatus, hasPIN, setPIN, verifyPIN, clearPIN } from '@/db/queries/childSafety'
import { PIN_CONSTRAINTS } from '@/types/childSafety'
import { consumeLimits, resetLimit } from '@/lib/durableLimit'
import { recordPinUnlock } from '@/lib/childSafetyLock'

/* -------------------------------------------------------------------------- */
/*  Failed-attempt limit (durable: a Map would not hold across Worker isolates) */
/* -------------------------------------------------------------------------- */

const RATE_WINDOW = { ms: PIN_CONSTRAINTS.RATE_LIMIT_DURATION * 1_000 } // 300 s
const MAX_ATTEMPTS = PIN_CONSTRAINTS.MAX_FAILED_ATTEMPTS
const attemptsKey = (userId: string) => `pin-fail:${userId}`

/**
 * Spends one attempt BEFORE the PIN is compared, atomically in the database, so
 * parallel guesses cannot all be checked against one stale count. A refused
 * call returns the 429 response to send back; a correct PIN resets the count.
 */
async function spendAttempt(userId: string): Promise<NextResponse | null> {
    const result = await consumeLimits([
        { key: attemptsKey(userId), limit: MAX_ATTEMPTS, window: RATE_WINDOW },
    ])
    if (result.allowed) return null
    const retryAfterSeconds = result.retryAfterSeconds
    return NextResponse.json(
        {
            success: false,
            error: `Too many failed attempts. Try again in ${retryAfterSeconds} seconds.`,
            rateLimited: true,
            retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
    )
}

async function resetRateLimit(userId: string): Promise<void> {
    await resetLimit(attemptsKey(userId), RATE_WINDOW)
}

/* -------------------------------------------------------------------------- */
/*  GET /api/child-safety/pin                                                  */
/* -------------------------------------------------------------------------- */

export const GET = withAuth(async (_request: NextRequest, userId: string) => {
    try {
        const status = await getPINStatus(userId)
        return NextResponse.json({ success: true, status })
    } catch (err) {
        console.error('[GET /api/child-safety/pin] error:', err)
        return NextResponse.json(
            { success: false, error: 'Failed to retrieve PIN status' },
            { status: 500 }
        )
    }
})

/* -------------------------------------------------------------------------- */
/*  POST /api/child-safety/pin                                                 */
/* -------------------------------------------------------------------------- */

export const POST = withAuth(async (request: NextRequest, userId: string) => {
    const { searchParams } = new URL(request.url)
    const action = searchParams.get('action') ?? 'set'

    let body: unknown
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 })
    }

    if (!body || typeof body !== 'object') {
        return NextResponse.json({ success: false, error: 'Missing request body' }, { status: 400 })
    }

    const bodyObj = body as Record<string, unknown>

    // ── action=verify ─────────────────────────────────────────────────────────
    if (action === 'verify') {
        const { pin } = bodyObj
        if (typeof pin !== 'string' || !pin) {
            return NextResponse.json({ success: false, error: 'pin is required' }, { status: 400 })
        }

        const refused = await spendAttempt(userId)
        if (refused) return refused

        try {
            const result = await verifyPIN(userId, pin)
            if (result.success) {
                await resetRateLimit(userId)
                // Lets the next save turn a PIN-locked Child Safety Mode off (lib/childSafetyLock.ts).
                await recordPinUnlock(userId)
                return NextResponse.json({ success: true })
            } else {
                return NextResponse.json(
                    { success: false, error: result.error ?? 'Incorrect PIN' },
                    { status: 401 }
                )
            }
        } catch (err) {
            console.error('[POST /api/child-safety/pin verify] error:', err)
            return NextResponse.json(
                { success: false, error: 'Failed to verify PIN' },
                { status: 500 }
            )
        }
    }

    // ── action=change ─────────────────────────────────────────────────────────
    if (action === 'change') {
        const { currentPin, newPin } = bodyObj
        if (typeof currentPin !== 'string' || !currentPin) {
            return NextResponse.json(
                { success: false, error: 'currentPin is required' },
                { status: 400 }
            )
        }
        if (typeof newPin !== 'string' || !newPin) {
            return NextResponse.json(
                { success: false, error: 'newPin is required' },
                { status: 400 }
            )
        }
        if (currentPin === newPin) {
            return NextResponse.json(
                { success: false, error: 'New PIN must differ from current PIN' },
                { status: 400 }
            )
        }

        const refused = await spendAttempt(userId)
        if (refused) return refused

        try {
            const verifyResult = await verifyPIN(userId, currentPin)
            if (!verifyResult.success) {
                return NextResponse.json(
                    { success: false, error: verifyResult.error ?? 'Current PIN is incorrect' },
                    { status: 401 }
                )
            }

            // Current PIN verified - set the new one.
            await setPIN(userId, newPin)
            await resetRateLimit(userId)
            return NextResponse.json({ success: true })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to change PIN'
            console.error('[POST /api/child-safety/pin change] error:', err)
            return NextResponse.json({ success: false, error: message }, { status: 500 })
        }
    }

    // ── action=set (default) ──────────────────────────────────────────────────
    const { pin } = bodyObj
    if (typeof pin !== 'string' || !pin) {
        return NextResponse.json({ success: false, error: 'pin is required' }, { status: 400 })
    }

    // Setting a PIN over an existing one would let anyone signed in replace the
    // parent's PIN, verify the new one and switch the mode off. Replacing it
    // goes through action=change, which checks the current PIN.
    if (await hasPIN(userId)) {
        return NextResponse.json(
            {
                success: false,
                error: 'A PIN is already set. Enter the current PIN to change it.',
            },
            { status: 409 }
        )
    }

    try {
        await setPIN(userId, pin)
        const status = await getPINStatus(userId)
        return NextResponse.json({ success: true, status }, { status: 201 })
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to set PIN'
        console.error('[POST /api/child-safety/pin set] error:', err)
        // Validation errors (wrong length, not numeric) get 400.
        if (
            message.includes('digits') ||
            message.includes('numbers') ||
            message.includes('required')
        ) {
            return NextResponse.json({ success: false, error: message }, { status: 400 })
        }
        return NextResponse.json({ success: false, error: message }, { status: 500 })
    }
})

/* -------------------------------------------------------------------------- */
/*  DELETE /api/child-safety/pin                                               */
/* -------------------------------------------------------------------------- */

export const DELETE = withAuth(async (request: NextRequest, userId: string) => {
    let body: unknown
    try {
        body = await request.json()
    } catch {
        // Body is optional for DELETE in some clients.
        body = {}
    }

    const { pin } = (body as Record<string, unknown>) ?? {}

    if (typeof pin !== 'string' || !pin) {
        return NextResponse.json(
            { success: false, error: 'Current PIN must be provided to remove it' },
            { status: 400 }
        )
    }

    const refused = await spendAttempt(userId)
    if (refused) return refused

    try {
        // Verify before deleting.
        const verifyResult = await verifyPIN(userId, pin)
        if (!verifyResult.success) {
            return NextResponse.json(
                { success: false, error: verifyResult.error ?? 'Incorrect PIN' },
                { status: 401 }
            )
        }

        await clearPIN(userId)
        await resetRateLimit(userId)
        return NextResponse.json({ success: true })
    } catch (err) {
        console.error('[DELETE /api/child-safety/pin] error:', err)
        return NextResponse.json({ success: false, error: 'Failed to remove PIN' }, { status: 500 })
    }
})
