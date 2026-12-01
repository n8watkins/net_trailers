/**
 * POST /api/reports
 *
 * Creates a content report (thread, reply, or poll).
 * Auth.js session is required - the reporter identity is derived server-side.
 *
 * Request body:
 *   contentId   string             - id of the reported thread/reply/poll
 *   contentType ReportContentType  - 'thread' | 'reply' | 'poll'
 *   reason      ReportReason       - one of the enum values from types/forum.ts
 *   details?    string             - optional free-text elaboration
 *
 * Answers 404 when the item does not exist or the reporter cannot see it (a
 * hidden poll), 400 for the reporter's own item, and 200 (no new row) when the
 * reporter already has a pending report on the same item. A new report is 201.
 * Admins review reports in /admin/content (app/api/admin/reports).
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { isCurrentUserAdmin } from '@/db/queries/_helpers'
import { getAuthorIdentity } from '@/db/queries/profiles'
import { consumeLimits, tooManyRequests } from '@/lib/durableLimit'
import { checkReportTarget, createContentReport } from '@/db/queries/contentReports'
import type { ReportContentType, ReportReason } from '@/types/forum'

const VALID_CONTENT_TYPES: ReportContentType[] = ['thread', 'reply', 'poll']
const VALID_REASONS: ReportReason[] = [
    'spam',
    'harassment',
    'inappropriate',
    'misinformation',
    'off-topic',
    'other',
]

async function handleCreateReport(request: NextRequest, userId: string): Promise<NextResponse> {
    let body: unknown
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Missing request body' }, { status: 400 })
    }

    const { contentId, contentType, reason, details } = body as Record<string, unknown>

    if (typeof contentId !== 'string' || !contentId.trim()) {
        return NextResponse.json({ error: 'contentId is required' }, { status: 400 })
    }
    if (!VALID_CONTENT_TYPES.includes(contentType as ReportContentType)) {
        return NextResponse.json(
            { error: `contentType must be one of: ${VALID_CONTENT_TYPES.join(', ')}` },
            { status: 400 }
        )
    }
    if (!VALID_REASONS.includes(reason as ReportReason)) {
        return NextResponse.json(
            { error: `reason must be one of: ${VALID_REASONS.join(', ')}` },
            { status: 400 }
        )
    }

    const limited = await consumeLimits([
        { key: `create-report:${userId}`, limit: 10, window: { ms: 60 * 60 * 1000 } },
    ])
    if (!limited.allowed) return tooManyRequests(limited)

    const id = contentId.trim()
    const problem = await checkReportTarget(
        contentType as ReportContentType,
        id,
        userId,
        await isCurrentUserAdmin()
    )
    if (problem === 'not_found') {
        return NextResponse.json({ error: 'That item was not found' }, { status: 404 })
    }
    if (problem === 'own_content') {
        return NextResponse.json({ error: 'You cannot report your own content' }, { status: 400 })
    }

    // The reporter's name comes from their profile, never from the request.
    const reporter = await getAuthorIdentity(userId)

    const { id: reportId, created } = await createContentReport({
        contentId: id,
        contentType: contentType as ReportContentType,
        // userId comes from the session - never from the request body
        reportedBy: userId,
        reporterName: reporter.name || 'User',
        reason: reason as ReportReason,
        details: typeof details === 'string' ? details.trim().slice(0, 1000) : undefined,
    })

    return NextResponse.json({ success: true, reportId }, { status: created ? 201 : 200 })
}

export const POST = withAuth(handleCreateReport)
