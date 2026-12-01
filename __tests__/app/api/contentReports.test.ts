/**
 * @jest-environment node
 *
 * Reporting a thread, reply or poll and the admin's actions on a report, against
 * an in-memory libSQL database with the real migrations, the real query modules
 * and the real route handlers.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { castVote, createPoll } from '@/db/queries/polls'
import { createReply, createThread, likeReply, likeThread } from '@/db/queries/threads'
import {
    adminAudit,
    contentReports,
    pollVotes,
    polls,
    rateLimits,
    replyLikes,
    threadLikes,
    threadReplies,
    threads,
    users,
} from '@/db/schema'

import { POST as dismissPOST } from '@/app/api/admin/reports/[id]/dismiss/route'
import { POST as removePOST } from '@/app/api/admin/reports/[id]/remove/route'
import { POST as reportPOST } from '@/app/api/reports/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock

const ADMIN = { id: 'admin-1', email: 'admin@example.com' }
const AUTHOR = 'author'
const REPORTER = 'reporter'
const REPORTER2 = 'reporter2'

function signInAs(user: { id: string; email: string } | null, isAdmin = false) {
    mockAuth.mockResolvedValue(
        user
            ? {
                  user: { ...user, isAdmin, signedInAt: Date.now() },
                  expires: new Date(Date.now() + 86400000).toISOString(),
              }
            : null
    )
}
const asUser = (id: string) => signInAs({ id, email: `${id}@example.com` })
const asAdmin = () => signInAs(ADMIN, true)

const report = (body: unknown) =>
    reportPOST(
        new NextRequest('https://nt.example/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        })
    )
const adminCall = (handler: typeof dismissPOST, id: string) =>
    handler(new NextRequest(`https://nt.example/api/admin/reports/${id}`, { method: 'POST' }), {
        params: Promise.resolve({ id }),
    })

let threadId: string
let replyId: string
let pollId: string
let hiddenPollId: string

async function makeContent() {
    const thread = await createThread({
        title: 'A thread',
        content: 'Thread body',
        category: 'general',
        userId: AUTHOR,
        userName: 'Author',
        userAvatar: null,
    })
    threadId = thread.id
    const reply = await createReply({
        threadId,
        userId: AUTHOR,
        userName: 'Author',
        userAvatar: null,
        content: 'A reply',
    })
    replyId = reply.id
    await likeThread(REPORTER, threadId)
    await likeReply(REPORTER, replyId)
    pollId = await createPoll({
        userId: AUTHOR,
        userName: 'Author',
        userAvatar: null,
        question: 'Best?',
        optionTexts: ['a', 'b'],
        category: 'general',
    })
    await castVote(pollId, REPORTER, ['option-0'])
    hiddenPollId = await createPoll({
        userId: AUTHOR,
        userName: 'Author',
        userAvatar: null,
        question: 'Secret?',
        optionTexts: ['a', 'b'],
        category: 'general',
    })
    await db.update(polls).set({ isHidden: true }).where(eq(polls.id, hiddenPollId))
}

beforeAll(async () => {
    const migDir = path.join(process.cwd(), 'db/migrations')
    for (const file of readdirSync(migDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()) {
        const statements = readFileSync(path.join(migDir, file), 'utf-8')
            .split('--> statement-breakpoint')
            .map((s) => s.trim())
            .filter(Boolean)
        for (const stmt of statements) await db.run(sql.raw(stmt))
    }
    await db
        .insert(users)
        .values([
            ADMIN,
            { id: AUTHOR, email: 'author@example.com', name: 'Author' },
            { id: REPORTER, email: 'reporter@example.com', name: 'Rita' },
            { id: REPORTER2, email: 'reporter2@example.com', name: 'Ravi' },
        ])
})

beforeEach(async () => {
    await db.delete(contentReports)
    await db.delete(adminAudit)
    await db.delete(rateLimits)
    // Foreign-key cascades are off in the test database: clear every table by hand.
    for (const table of [replyLikes, threadLikes, threadReplies, threads, pollVotes, polls]) {
        await db.delete(table)
    }
    await makeContent()
    asUser(REPORTER)
})

const reports = () => db.select().from(contentReports)

describe('POST /api/reports', () => {
    it.each([
        ['thread', () => threadId],
        ['reply', () => replyId],
        ['poll', () => pollId],
    ] as const)(
        'files a report on a %s with the reporter name from the profile',
        async (type, id) => {
            const res = await report({
                contentId: id(),
                contentType: type,
                reason: 'spam',
                details: 'ads',
                userName: 'Spoofed',
            })
            expect(res.status).toBe(201)
            const [row] = await reports()
            expect(row).toMatchObject({
                contentId: id(),
                contentType: type,
                reportedBy: REPORTER,
                reporterName: 'Rita',
                reason: 'spam',
                details: 'ads',
                status: 'pending',
                reviewedBy: null,
            })
        }
    )

    it('needs a signed-in user', async () => {
        signInAs(null)
        const res = await report({ contentId: threadId, contentType: 'thread', reason: 'spam' })
        expect(res.status).toBe(401)
        expect(await reports()).toHaveLength(0)
    })

    it('answers 404 for an item that does not exist', async () => {
        for (const contentType of ['thread', 'reply', 'poll']) {
            const res = await report({ contentId: 'nope', contentType, reason: 'spam' })
            expect(res.status).toBe(404)
        }
        expect(await reports()).toHaveLength(0)
    })

    it('answers 400 for your own item', async () => {
        asUser(AUTHOR)
        for (const [contentType, contentId] of [
            ['thread', threadId],
            ['reply', replyId],
            ['poll', pollId],
        ]) {
            const res = await report({ contentId, contentType, reason: 'spam' })
            expect(res.status).toBe(400)
        }
        expect(await reports()).toHaveLength(0)
    })

    it('returns success without a second row for a duplicate pending report', async () => {
        const body = { contentId: threadId, contentType: 'thread', reason: 'spam' }
        const first = await report(body)
        const second = await report({ ...body, reason: 'harassment' })
        expect(first.status).toBe(201)
        expect(second.status).toBe(200)
        expect((await second.json()).reportId).toBe((await first.json()).reportId)
        expect(await reports()).toHaveLength(1)

        // Another person may report the same item.
        asUser(REPORTER2)
        expect((await report(body)).status).toBe(201)
        expect(await reports()).toHaveLength(2)
    })

    it('allows a new report once the first was reviewed', async () => {
        const body = { contentId: threadId, contentType: 'thread', reason: 'spam' }
        await report(body)
        await db.update(contentReports).set({ status: 'dismissed' })
        expect((await report(body)).status).toBe(201)
        expect(await reports()).toHaveLength(2)
    })

    it('cannot report a hidden poll, except for an admin who can see it', async () => {
        const body = { contentId: hiddenPollId, contentType: 'poll', reason: 'spam' }
        expect((await report(body)).status).toBe(404)
        expect(await reports()).toHaveLength(0)

        asAdmin()
        expect((await report(body)).status).toBe(201)
    })

    it('rejects an unknown reason or content type', async () => {
        expect(
            (await report({ contentId: threadId, contentType: 'thread', reason: 'x' })).status
        ).toBe(400)
        expect(
            (await report({ contentId: threadId, contentType: 'ranking', reason: 'spam' })).status
        ).toBe(400)
    })
})

async function fileReport(
    contentId: string,
    contentType: 'thread' | 'reply' | 'poll',
    by = REPORTER
) {
    asUser(by)
    const res = await report({ contentId, contentType, reason: 'spam' })
    return (await res.json()).reportId as string
}

describe('POST /api/admin/reports/[id]/dismiss', () => {
    it('marks the report dismissed, keeps the content and audits it', async () => {
        const id = await fileReport(threadId, 'thread')
        asAdmin()
        const res = await adminCall(dismissPOST, id)
        expect(res.status).toBe(200)
        const [row] = await reports()
        expect(row).toMatchObject({ status: 'dismissed', reviewedBy: ADMIN.id })
        expect(row.reviewedAt).toEqual(expect.any(Number))
        expect(await db.select().from(threads)).toHaveLength(1)
        const [entry] = await db.select().from(adminAudit)
        expect(entry).toMatchObject({ action: 'report.dismiss', actorId: ADMIN.id })
        expect(entry.details).toMatchObject({ reportId: id, contentType: 'thread' })
    })

    it('answers 404 for an unknown report and 409 for a reviewed one', async () => {
        asAdmin()
        expect((await adminCall(dismissPOST, 'nope')).status).toBe(404)
        const id = await fileReport(threadId, 'thread')
        asAdmin()
        expect((await adminCall(dismissPOST, id)).status).toBe(200)
        expect((await adminCall(dismissPOST, id)).status).toBe(409)
        expect(await db.select().from(adminAudit)).toHaveLength(1)
    })

    it('answers 403 to a non-admin and 401 to a visitor', async () => {
        const id = await fileReport(threadId, 'thread')
        asUser(REPORTER)
        expect((await adminCall(dismissPOST, id)).status).toBe(403)
        signInAs(null)
        expect((await adminCall(dismissPOST, id)).status).toBe(401)
        expect((await reports())[0].status).toBe('pending')
    })
})

describe('POST /api/admin/reports/[id]/remove', () => {
    it('removes a thread with its replies and likes, and closes sibling reports', async () => {
        const id = await fileReport(threadId, 'thread')
        await fileReport(threadId, 'thread', REPORTER2)
        const replyReport = await fileReport(replyId, 'reply')
        const other = await fileReport(pollId, 'poll')
        asAdmin()

        const res = await adminCall(removePOST, id)
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ status: 'removed', reportsClosed: 3 })

        expect(await db.select().from(threads)).toHaveLength(0)
        expect(await db.select().from(threadReplies)).toHaveLength(0)
        expect(await db.select().from(threadLikes)).toHaveLength(0)
        expect(await db.select().from(replyLikes)).toHaveLength(0)

        const rows = await reports()
        const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
        expect(byId[id]).toMatchObject({ status: 'removed', reviewedBy: ADMIN.id })
        expect(byId[replyReport].status).toBe('removed')
        expect(rows.filter((r) => r.contentId === threadId)).toHaveLength(2)
        expect(
            rows.filter((r) => r.contentId === threadId).every((r) => r.status === 'removed')
        ).toBe(true)
        expect(byId[other].status).toBe('pending')

        const [entry] = await db.select().from(adminAudit)
        expect(entry).toMatchObject({ action: 'report.remove' })
        expect(entry.details).toMatchObject({ reportId: id, reportsClosed: 3 })
    })

    it('removes a reply only, and decrements the reply count', async () => {
        const id = await fileReport(replyId, 'reply')
        await fileReport(replyId, 'reply', REPORTER2)
        asAdmin()
        expect((await adminCall(removePOST, id)).status).toBe(200)

        expect(await db.select().from(threadReplies)).toHaveLength(0)
        expect(await db.select().from(replyLikes)).toHaveLength(0)
        const [thread] = await db.select().from(threads)
        expect(thread.replyCount).toBe(0)
        expect((await reports()).every((r) => r.status === 'removed')).toBe(true)
    })

    it('removes a poll with its votes', async () => {
        const id = await fileReport(pollId, 'poll')
        asAdmin()
        expect((await adminCall(removePOST, id)).status).toBe(200)

        expect(await db.select().from(pollVotes)).toHaveLength(0)
        const left = await db.select().from(polls)
        expect(left.map((p) => p.id)).toEqual([hiddenPollId])
        expect((await reports())[0]).toMatchObject({ status: 'removed', reviewedBy: ADMIN.id })
    })

    it('closes the report when the item is already gone', async () => {
        const id = await fileReport(pollId, 'poll')
        await db.delete(polls).where(eq(polls.id, pollId))
        asAdmin()
        const res = await adminCall(removePOST, id)
        expect(res.status).toBe(200)
        expect(await res.json()).toMatchObject({ contentGone: true })
        expect((await reports())[0].status).toBe('removed')
    })

    it('answers 404 for an unknown report and 409 for a reviewed one', async () => {
        asAdmin()
        expect((await adminCall(removePOST, 'nope')).status).toBe(404)
        const id = await fileReport(threadId, 'thread')
        asAdmin()
        expect((await adminCall(removePOST, id)).status).toBe(200)
        expect((await adminCall(removePOST, id)).status).toBe(409)
        const dismissed = await fileReport(pollId, 'poll')
        asAdmin()
        await adminCall(dismissPOST, dismissed)
        expect((await adminCall(removePOST, dismissed)).status).toBe(409)
        expect(await db.select().from(polls)).toHaveLength(2)
    })

    it('answers 403 to a non-admin, and needs a fresh admin sign-in', async () => {
        const id = await fileReport(threadId, 'thread')
        asUser(REPORTER)
        expect((await adminCall(removePOST, id)).status).toBe(403)
        mockAuth.mockResolvedValue({
            user: { ...ADMIN, isAdmin: true, signedInAt: Date.now() - 60 * 60 * 1000 },
            expires: new Date(Date.now() + 86400000).toISOString(),
        })
        const stale = await adminCall(removePOST, id)
        expect(stale.status).toBe(403)
        expect((await stale.json()).code).toBe('reauth_required')
        expect(await db.select().from(threads)).toHaveLength(1)
        expect((await reports())[0].status).toBe('pending')
    })
})
