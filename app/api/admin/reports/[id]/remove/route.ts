/**
 * POST /api/admin/reports/[id]/remove (admin only, fresh sign-in): delete the
 * reported thread, reply or poll with the same queries an owner's delete uses,
 * then mark every pending report on that item `removed`. 404 for an unknown
 * report, 409 for one that was already reviewed. Audited as `report.remove`.
 * Nobody is emailed or notified.
 */

import { NextRequest, NextResponse } from 'next/server'

import { removeReportedContent } from '@/db/queries/contentReports'
import { writeAdminAudit } from '@/lib/admin/audit'
import { requireAdmin } from '@/lib/admin/guard'
import { reportIdParam } from '@/lib/admin/schemas'
import { deletePostImages } from '@/lib/postUploads'

export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
    const guard = await requireAdmin({ fresh: true })
    if (!guard.ok) return guard.response

    const id = reportIdParam.safeParse((await context.params).id)
    if (!id.success) return NextResponse.json({ error: 'Report not found' }, { status: 404 })

    const result = await removeReportedContent(id.data, guard.actor.userId)
    if (!result.ok) {
        await deletePostImages(result.removedImages ?? [])
        return result.error === 'not_found'
            ? NextResponse.json({ error: 'Report not found' }, { status: 404 })
            : NextResponse.json({ error: 'This report was already reviewed' }, { status: 409 })
    }

    await deletePostImages(result.removedImages ?? [])

    await writeAdminAudit(guard.actor, 'report.remove', {
        reportId: id.data,
        contentType: result.contentType,
        contentId: result.contentId,
        reportsClosed: result.closed,
        contentGone: result.contentGone ?? false,
    })
    return NextResponse.json({
        success: true,
        status: 'removed',
        reportsClosed: result.closed,
        contentGone: result.contentGone ?? false,
    })
}
