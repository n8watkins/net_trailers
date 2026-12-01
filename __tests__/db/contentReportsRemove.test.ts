/**
 * @jest-environment node
 *
 * Removing reported content against an in-memory libSQL database: an owner deleting the item
 * at the same moment, and two admins removing at the same moment.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'

import { auth } from '@/auth'
import { db } from '@/db'
import { contentReports, polls, users } from '@/db/schema'
import { removeReportedContent } from '@/db/queries/contentReports'
import { getPollById } from '@/db/queries/polls'

jest.mock('@/auth', () => ({ auth: jest.fn() }))
jest.mock('@/db/queries/polls', () => {
    const actual = jest.requireActual('@/db/queries/polls')
    return { ...actual, getPollById: jest.fn(actual.getPollById) }
})

const options = [
    { id: 'option-0', text: 'a', votes: 0, percentage: 0 },
    { id: 'option-1', text: 'b', votes: 0, percentage: 0 },
]

async function seedPollReport(pollId: string, reportId: string) {
    await db.insert(polls).values({
        id: pollId,
        userId: 'owner',
        question: 'q?',
        category: 'general',
        createdAt: 1,
        options,
    })
    await db.insert(contentReports).values({
        id: reportId,
        contentId: pollId,
        contentType: 'poll',
        reportedBy: 'rep',
        reason: 'spam',
        createdAt: 1,
    })
}

const statusOf = async (reportId: string) =>
    (await db.select().from(contentReports).where(eq(contentReports.id, reportId)))[0]

beforeAll(async () => {
    const migDir = path.join(process.cwd(), 'db/migrations')
    for (const sqlFile of readdirSync(migDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()) {
        const statements = readFileSync(path.join(migDir, sqlFile), 'utf-8')
            .split('--> statement-breakpoint')
            .map((s) => s.trim())
            .filter(Boolean)
        for (const stmt of statements) await db.run(sql.raw(stmt))
    }
    await db
        .insert(users)
        .values(['owner', 'rep', 'adm1', 'adm2'].map((id) => ({ id, email: `${id}@test.dev` })))
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'adm1', isAdmin: true } })
})

describe('removeReportedContent', () => {
    it('removes a reported poll and closes its report', async () => {
        await seedPollReport('poll-plain', 'rep-plain')
        const result = await removeReportedContent('rep-plain', 'adm1')
        expect(result).toMatchObject({ ok: true, closed: 1 })
        expect((await statusOf('rep-plain')).status).toBe('removed')
        expect(await getPollById('poll-plain')).toBeNull()
    })

    it('treats a poll its owner deleted a moment earlier as gone and still closes the report', async () => {
        await seedPollReport('poll-race', 'rep-race')
        ;(getPollById as jest.Mock).mockImplementationOnce(async (id: string) => {
            const stale = await jest.requireActual('@/db/queries/polls').getPollById(id)
            await db.delete(polls).where(eq(polls.id, id)) // the owner's delete lands here
            return stale
        })
        const result = await removeReportedContent('rep-race', 'adm1')
        expect(result).toMatchObject({ ok: true, closed: 1, contentGone: true })
        const report = await statusOf('rep-race')
        expect(report.status).toBe('removed')
        expect(report.reviewedBy).toBe('adm1')
    })

    it('lets only one of two simultaneous admins win', async () => {
        await seedPollReport('poll-two', 'rep-two')
        // Admin 1 has read the report as pending; admin 2 completes a removal before admin 1
        // gets to delete (the in-memory test client has one connection, so the interleaving
        // is forced here instead of run in parallel).
        let second: Awaited<ReturnType<typeof removeReportedContent>> | undefined
        ;(getPollById as jest.Mock).mockImplementationOnce(async (id: string) => {
            const stale = await jest.requireActual('@/db/queries/polls').getPollById(id)
            second = await removeReportedContent('rep-two', 'adm2')
            return stale
        })
        const first = await removeReportedContent('rep-two', 'adm1')
        expect(second).toMatchObject({ ok: true, closed: 1 })
        expect(first).toMatchObject({ ok: false, error: 'already_reviewed' })
        expect((await statusOf('rep-two')).reviewedBy).toBe('adm2')
    })
})
