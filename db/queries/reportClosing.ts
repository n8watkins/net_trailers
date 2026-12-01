/**
 * Closing the pending reports on content that is being deleted.
 *
 * A report is `pending`, `dismissed` or `removed`. When the reported thread, reply or poll is
 * deleted (by its owner, by a thread owner deleting a reply, by an admin through the normal
 * delete, or with the account), its pending reports are closed as `removed`: the content is gone,
 * which is what that status says, so no new status or migration is needed. `reviewedBy` is the
 * admin who deleted it, or null when nobody on the report flow did (the admin UI shows both as
 * "Content removed").
 *
 * Runs on the caller's transaction so the delete and the closing succeed or fail together.
 */

import { and, eq, inArray } from 'drizzle-orm'

import type { db } from '@/db'
import { contentReports } from '@/db/schema'
import type { ReportContentType } from '@/types/forum'

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Ids per SQL statement, well under SQLite's variable limit. */
const CHUNK = 50

/** Close the pending reports on each [type, ids] group; returns the ids of the reports closed. */
export async function closeReportsOnDeletedContent(
    tx: Tx,
    targets: Array<[ReportContentType, string[]]>,
    reviewedBy: string | null = null
): Promise<string[]> {
    const reviewedAt = Date.now()
    const closed: string[] = []
    for (const [type, ids] of targets) {
        for (let i = 0; i < ids.length; i += CHUNK) {
            const rows = await tx
                .update(contentReports)
                .set({ status: 'removed', reviewedBy, reviewedAt })
                .where(
                    and(
                        eq(contentReports.contentType, type),
                        inArray(contentReports.contentId, ids.slice(i, i + CHUNK)),
                        eq(contentReports.status, 'pending')
                    )
                )
                .returning({ id: contentReports.id })
            closed.push(...rows.map((r) => r.id))
        }
    }
    return closed
}
