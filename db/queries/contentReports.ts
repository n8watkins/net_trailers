/**
 * Content reports queries (Drizzle / Turso).
 *
 * The contentReports table is defined in db/schema.ts. A visitor reports a
 * thread, a reply or a poll (`createContentReport`); an admin then dismisses
 * the report or removes the reported item (`dismissContentReport`,
 * `removeReportedContent`). `status` is `pending`, `dismissed` or `removed`.
 */

import { and, eq, inArray } from 'drizzle-orm'

import { db } from '@/db'
import { contentReports, threadReplies } from '@/db/schema'
import { canSeePoll, deletePoll, getPollById } from '@/db/queries/polls'
import {
    deleteReply,
    deleteThread,
    getReplyById,
    getThreadById,
    type PostImage,
} from '@/db/queries/threads'
import type { ReportContentType, ReportReason } from '@/types/forum'

export interface CreateContentReportInput {
    contentId: string
    contentType: ReportContentType
    reportedBy: string
    reporterName: string
    reason: ReportReason
    details?: string
}

/** Why a report cannot be filed: the item is missing or hidden, or it is the reporter's own. */
export type ReportTargetError = 'not_found' | 'own_content'

/**
 * Check that `contentId` can be reported by `reporterId`: it must exist, the
 * reporter must be able to see it (a hidden poll answers "not found" to
 * everyone but its owner and admins), and it must not be the reporter's own.
 */
export async function checkReportTarget(
    contentType: ReportContentType,
    contentId: string,
    reporterId: string,
    reporterIsAdmin: boolean
): Promise<ReportTargetError | null> {
    let ownerId: string | null = null
    if (contentType === 'thread') {
        ownerId = (await getThreadById(contentId))?.userId ?? null
    } else if (contentType === 'reply') {
        ownerId = (await getReplyById(contentId))?.userId ?? null
    } else {
        const poll = await getPollById(contentId)
        if (poll && canSeePoll(poll, reporterId, reporterIsAdmin)) ownerId = poll.userId
    }
    if (ownerId === null) return 'not_found'
    if (ownerId === reporterId) return 'own_content'
    return null
}

/**
 * Insert a new content report, unless this reporter already has a pending
 * report on the same item (then that report's id comes back, `created: false`).
 *
 * The caller (API route) is responsible for deriving `reportedBy` from the
 * Auth.js session so the client cannot spoof the reporter identity, and for
 * checking the target with `checkReportTarget`.
 */
export async function createContentReport(
    input: CreateContentReportInput
): Promise<{ id: string; created: boolean }> {
    return db.transaction(async (tx) => {
        const [existing] = await tx
            .select({ id: contentReports.id })
            .from(contentReports)
            .where(
                and(
                    eq(contentReports.reportedBy, input.reportedBy),
                    eq(contentReports.contentId, input.contentId),
                    eq(contentReports.contentType, input.contentType),
                    eq(contentReports.status, 'pending')
                )
            )
            .limit(1)
        if (existing) return { id: existing.id, created: false }

        const [row] = await tx
            .insert(contentReports)
            .values({
                contentId: input.contentId,
                contentType: input.contentType,
                reportedBy: input.reportedBy,
                reporterName: input.reporterName,
                reason: input.reason,
                details: input.details ?? '',
                createdAt: Date.now(),
                status: 'pending',
            })
            .returning({ id: contentReports.id })
        return { id: row.id, created: true }
    })
}

export type ReviewResult =
    | {
          ok: true
          contentType: string
          contentId: string
          closed: number
          contentGone?: boolean
          /** Images of the removed posts; the route deletes the files (lib/postUploads.ts). */
          removedImages?: PostImage[]
      }
    | {
          ok: false
          error: 'not_found' | 'already_reviewed'
          /** Images this call deleted before it lost the race; the route still deletes the files. */
          removedImages?: PostImage[]
      }

async function getReport(reportId: string) {
    const [row] = await db
        .select()
        .from(contentReports)
        .where(eq(contentReports.id, reportId))
        .limit(1)
    return row ?? null
}

/** Mark one pending report reviewed with no change to the content. */
export async function dismissContentReport(
    reportId: string,
    adminId: string
): Promise<ReviewResult> {
    const report = await getReport(reportId)
    if (!report) return { ok: false, error: 'not_found' }
    if (report.status !== 'pending') return { ok: false, error: 'already_reviewed' }

    // The status check in the WHERE keeps two admins from both succeeding.
    const updated = await db
        .update(contentReports)
        .set({ status: 'dismissed', reviewedBy: adminId, reviewedAt: Date.now() })
        .where(and(eq(contentReports.id, reportId), eq(contentReports.status, 'pending')))
        .returning({ id: contentReports.id })
    if (updated.length === 0) return { ok: false, error: 'already_reviewed' }

    return { ok: true, contentType: report.contentType, contentId: report.contentId, closed: 1 }
}

/**
 * Delete the reported thread, reply or poll with the same queries an owner's
 * delete uses (replies, likes and votes go with it), then mark every pending
 * report on that item `removed`. Removing a thread also closes the pending
 * reports on its replies. An item that is already gone (its owner deleted it)
 * still closes the reports, with `contentGone: true`.
 */
export async function removeReportedContent(
    reportId: string,
    adminId: string
): Promise<ReviewResult> {
    const report = await getReport(reportId)
    if (!report) return { ok: false, error: 'not_found' }
    if (report.status !== 'pending') return { ok: false, error: 'already_reviewed' }

    const { contentType, contentId } = report
    let contentGone = false
    let removedImages: PostImage[] = []
    // Reports the delete itself closed (db/queries/reportClosing.ts), reviewed by this admin.
    const closedByDelete = new Set<string>()
    // [type, ids] groups whose pending reports are closed along with this one.
    const closeTargets: Array<[string, string[]]> = [[contentType, [contentId]]]

    if (contentType === 'thread') {
        const replyRows = await db
            .select({ id: threadReplies.id })
            .from(threadReplies)
            .where(eq(threadReplies.threadId, contentId))
        if (replyRows.length > 0) closeTargets.push(['reply', replyRows.map((r) => r.id)])
        const deleted = await deleteThread(contentId, adminId, true)
        contentGone = !deleted
        removedImages = deleted?.images ?? []
        for (const id of deleted?.closedReportIds ?? []) closedByDelete.add(id)
    } else if (contentType === 'reply') {
        const deleted = await deleteReply(contentId, adminId, true)
        contentGone = !deleted
        removedImages = deleted?.images ?? []
        for (const id of deleted?.closedReportIds ?? []) closedByDelete.add(id)
    } else if (contentType === 'poll') {
        if (await getPollById(contentId)) {
            try {
                const deleted = await deletePoll(contentId, adminId)
                for (const id of deleted.closedReportIds) closedByDelete.add(id)
            } catch (error) {
                // Its owner may delete it between the check and here: that is content gone.
                if (await getPollById(contentId)) throw error
                contentGone = true
            }
        } else {
            contentGone = true
        }
    } else {
        return { ok: false, error: 'not_found' }
    }

    const reviewedAt = Date.now()
    // What the delete did not close (an item already gone) is closed here.
    let closed = closedByDelete.size
    let closedThisReport = closedByDelete.has(reportId)
    for (const [type, ids] of closeTargets) {
        for (let i = 0; i < ids.length; i += 50) {
            const rows = await db
                .update(contentReports)
                .set({ status: 'removed', reviewedBy: adminId, reviewedAt })
                .where(
                    and(
                        eq(contentReports.contentType, type),
                        inArray(contentReports.contentId, ids.slice(i, i + 50)),
                        eq(contentReports.status, 'pending')
                    )
                )
                .returning({ id: contentReports.id })
            closed += rows.length
            if (rows.some((r) => r.id === reportId)) closedThisReport = true
        }
    }

    // Two admins removing at once: only the one whose update closed this report wins,
    // so only one audit entry is written. The loser still hands back the images it deleted.
    if (!closedThisReport) return { ok: false, error: 'already_reviewed', removedImages }

    return {
        ok: true,
        contentType,
        contentId,
        closed,
        ...(contentGone && { contentGone }),
        removedImages,
    }
}
