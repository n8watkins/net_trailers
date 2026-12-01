/**
 * @jest-environment node
 *
 * Open reports on content that is deleted by someone other than the report flow:
 * the owner, a thread owner deleting a reply, an admin through the normal delete, and
 * account deletion. They are closed as `removed` (the content is gone) in the same
 * transaction as the delete.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'

import { auth } from '@/auth'
import { db } from '@/db'
import { contentReports, polls, threadReplies, threads, users } from '@/db/schema'
import { deleteUserAccount } from '@/db/queries/account'
import { removeReportedContent } from '@/db/queries/contentReports'
import { deletePoll } from '@/db/queries/polls'
import { deleteReply, deleteThread } from '@/db/queries/threads'

jest.mock('@/auth', () => ({ auth: jest.fn().mockResolvedValue(null) }))

const asAdmin = (id: string | null) =>
    (auth as jest.Mock).mockResolvedValue(id ? { user: { id, isAdmin: true } } : null)

const options = [
    { id: 'option-0', text: 'a', votes: 0, percentage: 0 },
    { id: 'option-1', text: 'b', votes: 0, percentage: 0 },
]

async function seedThread(id: string, owner: string, replyId?: string, replyAuthor = 'other') {
    await db.insert(threads).values({
        id,
        title: 't',
        content: 'c',
        category: 'general',
        userId: owner,
        createdAt: 1,
        updatedAt: 1,
    })
    if (replyId) {
        await db.insert(threadReplies).values({
            id: replyId,
            threadId: id,
            userId: replyAuthor,
            content: 'r',
            createdAt: 1,
        })
    }
}

async function report(id: string, contentType: string, contentId: string) {
    await db.insert(contentReports).values({
        id,
        contentId,
        contentType,
        reportedBy: 'rep',
        reason: 'spam',
        createdAt: 1,
    })
}

const row = async (id: string) =>
    (await db.select().from(contentReports).where(eq(contentReports.id, id)))[0]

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
        .values(['owner', 'other', 'rep', 'adm'].map((id) => ({ id, email: `${id}@test.dev` })))
})

afterEach(() => asAdmin(null))

describe('reports on content deleted by its owner', () => {
    it('closes the reports on a thread and its replies when the owner deletes the thread', async () => {
        await seedThread('t1', 'owner', 'r1')
        await report('rep-t1', 'thread', 't1')
        await report('rep-r1', 'reply', 'r1')
        await deleteThread('t1', 'owner', false)
        for (const id of ['rep-t1', 'rep-r1']) {
            const r = await row(id)
            expect(r.status).toBe('removed')
            expect(r.reviewedBy).toBeNull()
            expect(r.reviewedAt).toEqual(expect.any(Number))
        }
    })

    it('closes the reports on a reply when its author or the thread owner deletes it', async () => {
        await seedThread('t2', 'owner', 'r2')
        await report('rep-r2', 'reply', 'r2')
        await deleteReply('r2', 'owner', false)
        expect((await row('rep-r2')).status).toBe('removed')
    })

    it('closes the reports on a poll when its owner deletes it', async () => {
        await db.insert(polls).values({
            id: 'p1',
            userId: 'owner',
            question: 'q?',
            category: 'general',
            createdAt: 1,
            options,
        })
        await report('rep-p1', 'poll', 'p1')
        await deletePoll('p1', 'owner')
        expect((await row('rep-p1')).status).toBe('removed')
    })

    it('leaves reports on other content, and reports already reviewed, alone', async () => {
        await seedThread('t3', 'owner')
        await seedThread('t4', 'owner')
        await report('rep-t3', 'thread', 't3')
        await report('rep-t4', 'thread', 't4')
        await db
            .update(contentReports)
            .set({ status: 'dismissed', reviewedBy: 'adm', reviewedAt: 5 })
            .where(eq(contentReports.id, 'rep-t3'))
        await deleteThread('t3', 'owner', false)
        expect((await row('rep-t4')).status).toBe('pending')
        expect(await row('rep-t3')).toMatchObject({ status: 'dismissed', reviewedBy: 'adm' })
    })

    it('keeps an admin who deletes the item as the reviewer', async () => {
        await seedThread('t5', 'owner')
        await report('rep-t5', 'thread', 't5')
        await deleteThread('t5', 'adm', true)
        expect(await row('rep-t5')).toMatchObject({ status: 'removed', reviewedBy: 'adm' })
    })

    it('answers an admin who removes a reported item its owner just deleted with already reviewed', async () => {
        await db.insert(polls).values({
            id: 'p2',
            userId: 'owner',
            question: 'q?',
            category: 'general',
            createdAt: 1,
            options,
        })
        await report('rep-p2', 'poll', 'p2')
        asAdmin('adm')
        // The owner deletes it (closing the report) before the admin acts on the stale list.
        await deletePoll('p2', 'owner')
        expect(await removeReportedContent('rep-p2', 'adm')).toEqual({
            ok: false,
            error: 'already_reviewed',
        })
    })

    it('closes the reports on everything an account deletion removes', async () => {
        await db.insert(users).values({ id: 'gone', email: 'gone@test.dev' })
        await seedThread('t6', 'gone', 'r6', 'other')
        await seedThread('t7', 'other', 'r7', 'gone')
        await db.insert(polls).values({
            id: 'p3',
            userId: 'gone',
            question: 'q?',
            category: 'general',
            createdAt: 1,
            options,
        })
        await report('rep-t6', 'thread', 't6')
        await report('rep-r6', 'reply', 'r6')
        await report('rep-r7', 'reply', 'r7')
        await report('rep-p3', 'poll', 'p3')
        await report('rep-t7', 'thread', 't7')
        await deleteUserAccount('gone')
        for (const id of ['rep-t6', 'rep-r6', 'rep-r7', 'rep-p3']) {
            expect(await row(id)).toMatchObject({ status: 'removed', reviewedBy: null })
        }
        expect((await row('rep-t7')).status).toBe('pending')
    })
})
