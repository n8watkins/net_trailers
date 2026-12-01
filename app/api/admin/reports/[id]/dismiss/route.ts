/**
 * POST /api/admin/reports/[id]/dismiss (admin only): mark one pending report
 * reviewed (`dismissed`) and leave the content as it is. 404 for an unknown
 * report, 409 for one that was already reviewed. Audited as `report.dismiss`.
 * Nobody is emailed or notified.
 */

import { NextRequest, NextResponse } from 'next/server'

import { dismissContentReport } from '@/db/queries/contentReports'
import { writeAdminAudit } from '@/lib/admin/audit'
import { requireAdmin } from '@/lib/admin/guard'
import { reportIdParam } from '@/lib/admin/schemas'

export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
    const guard = await requireAdmin()
    if (!guard.ok) return guard.response

    const id = reportIdParam.safeParse((await context.params).id)
    if (!id.success) return NextResponse.json({ error: 'Report not found' }, { status: 404 })

    const result = await dismissContentReport(id.data, guard.actor.userId)
    if (!result.ok) {
        return result.error === 'not_found'
            ? NextResponse.json({ error: 'Report not found' }, { status: 404 })
            : NextResponse.json({ error: 'This report was already reviewed' }, { status: 409 })
    }

    await writeAdminAudit(guard.actor, 'report.dismiss', {
        reportId: id.data,
        contentType: result.contentType,
        contentId: result.contentId,
    })
    return NextResponse.json({ success: true, status: 'dismissed' })
}
