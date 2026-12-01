/**
 * @jest-environment node
 *
 * Deleting or editing a thread or reply removes the post's uploaded image
 * files (R2, faked here) through every path: the owner's routes, a thread owner
 * deleting someone's reply, and the admin removal of a reported post. Runs
 * against an in-memory libSQL database with the real migrations and the real
 * query modules and route handlers.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { createContentReport } from '@/db/queries/contentReports'
import { createReply, createThread } from '@/db/queries/threads'
import {
    adminAudit,
    contentReports,
    rateLimits,
    replyLikes,
    threadLikes,
    threadReplies,
    threads,
    users,
} from '@/db/schema'
import type { UploadBucket } from '@/lib/uploads'

import { POST as removePOST } from '@/app/api/admin/reports/[id]/remove/route'
import {
    DELETE as deleteThreadRoute,
    PATCH as patchThreadRoute,
} from '@/app/api/threads/[id]/route'
import { DELETE as deleteReplyRoute } from '@/app/api/threads/replies/[replyId]/route'

class FakeBucket implements UploadBucket {
    keys = new Set<string>()
    failDelete = false
    async list() {
        return { objects: [], truncated: false }
    }
    async delete(keys: string | string[]) {
        if (this.failDelete) throw new Error('R2 unavailable')
        for (const key of Array.isArray(keys) ? keys : [keys]) this.keys.delete(key)
    }
}

let bucket: FakeBucket | undefined
jest.mock('@/lib/cloudflare/env', () => ({
    cloudflareEnv: () => (bucket ? { UPLOADS: bucket } : undefined),
}))

const mockAuth = auth as unknown as jest.Mock

const ADMIN = { id: 'admin-1', email: 'admin@example.com' }
const AUTHOR = 'author'
const OTHER = 'other'

function signInAs(user: { id: string; email: string }, isAdmin = false) {
    mockAuth.mockResolvedValue({
        user: { ...user, isAdmin, signedInAt: Date.now() },
        expires: new Date(Date.now() + 86400000).toISOString(),
    })
}
const asUser = (id: string) => signInAs({ id, email: `${id}@example.com` })

const up = (user: string, name: string) => `/uploads/${user}/${name}.png`
const key = (user: string, name: string) => `uploads/${user}/${name}.png`

const ALL_KEYS = [
    key(AUTHOR, 'thread'),
    key(AUTHOR, 'reply'),
    key(AUTHOR, 'nested'),
    key(AUTHOR, 'shared'),
    key(OTHER, 'theirs'),
    key(OTHER, 'othersreply'),
]

const call = (handler: (r: NextRequest, c: never) => Promise<Response>, url: string, id: string) =>
    handler(new NextRequest(url, { method: 'DELETE' }), {
        params: Promise.resolve({ id, replyId: id }),
    } as never)

async function makeThread(images: string[], userId = AUTHOR) {
    return createThread({
        title: 'T',
        content: 'body',
        category: 'general',
        userId,
        userName: userId,
        userAvatar: null,
        images,
    })
}
async function makeReply(threadId: string, images: string[], userId = AUTHOR) {
    return createReply({
        threadId,
        userId,
        userName: userId,
        userAvatar: null,
        content: 'reply',
        images,
    })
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
            { id: OTHER, email: 'other@example.com', name: 'Other' },
        ])
})

beforeEach(async () => {
    await db.delete(contentReports)
    await db.delete(adminAudit)
    await db.delete(rateLimits)
    for (const table of [replyLikes, threadLikes, threadReplies, threads]) await db.delete(table)
    bucket = new FakeBucket()
    for (const k of ALL_KEYS) bucket.keys.add(k)
})

afterEach(() => jest.restoreAllMocks())

describe('deleting a thread', () => {
    it('removes the images of the thread and of all its replies, only the author own files', async () => {
        const thread = await makeThread([up(AUTHOR, 'thread'), up(OTHER, 'theirs')])
        await makeReply(thread.id, [up(AUTHOR, 'reply')])
        await makeReply(thread.id, [up(OTHER, 'othersreply')], OTHER)
        asUser(AUTHOR)

        const res = await call(deleteThreadRoute, 'https://nt.example/api/threads/x', thread.id)

        expect(res.status).toBe(200)
        expect(await db.select().from(threads).where(eq(threads.id, thread.id))).toHaveLength(0)
        // Own files gone (thread, own reply, the other user's own reply image);
        // the foreign key listed on the author's thread is never touched.
        expect([...bucket!.keys].sort()).toEqual(
            [key(AUTHOR, 'nested'), key(AUTHOR, 'shared'), key(OTHER, 'theirs')].sort()
        )
    })

    it('ignores urls that are not uploads', async () => {
        const thread = await makeThread([])
        await db
            .update(threads)
            .set({
                images: [
                    'https://evil.example/pic.png',
                    '/uploads/../x',
                    '/other/author/thread.png',
                ],
            })
            .where(eq(threads.id, thread.id))
        asUser(AUTHOR)

        const res = await call(deleteThreadRoute, 'https://nt.example/api/threads/x', thread.id)

        expect(res.status).toBe(200)
        expect(bucket!.keys.size).toBe(ALL_KEYS.length)
    })

    it('keeps a file another thread of the same author still shows', async () => {
        const a = await makeThread([up(AUTHOR, 'shared'), up(AUTHOR, 'thread')])
        await makeThread([up(AUTHOR, 'shared')])
        asUser(AUTHOR)

        await call(deleteThreadRoute, 'https://nt.example/api/threads/x', a.id)

        expect(bucket!.keys.has(key(AUTHOR, 'shared'))).toBe(true)
        expect(bucket!.keys.has(key(AUTHOR, 'thread'))).toBe(false)
    })

    it('keeps a file a reply of the same author still shows', async () => {
        const a = await makeThread([up(AUTHOR, 'shared')])
        const b = await makeThread([])
        await makeReply(b.id, [up(AUTHOR, 'shared')])
        asUser(AUTHOR)

        await call(deleteThreadRoute, 'https://nt.example/api/threads/x', a.id)

        expect(bucket!.keys.has(key(AUTHOR, 'shared'))).toBe(true)
    })

    it('still deletes the thread when the bucket delete fails', async () => {
        const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
        bucket!.failDelete = true
        const thread = await makeThread([up(AUTHOR, 'thread')])
        asUser(AUTHOR)

        const res = await call(deleteThreadRoute, 'https://nt.example/api/threads/x', thread.id)

        expect(res.status).toBe(200)
        expect(await db.select().from(threads).where(eq(threads.id, thread.id))).toHaveLength(0)
        expect(errors).toHaveBeenCalled()
    })

    it('still deletes the thread when there is no bucket (local dev, tests)', async () => {
        bucket = undefined
        const thread = await makeThread([up(AUTHOR, 'thread')])
        asUser(AUTHOR)

        const res = await call(deleteThreadRoute, 'https://nt.example/api/threads/x', thread.id)

        expect(res.status).toBe(200)
    })

    it('deletes nothing when the caller may not delete the thread', async () => {
        const thread = await makeThread([up(AUTHOR, 'thread')])
        asUser(OTHER)

        const res = await call(deleteThreadRoute, 'https://nt.example/api/threads/x', thread.id)

        expect(res.status).toBe(404)
        expect(bucket!.keys.has(key(AUTHOR, 'thread'))).toBe(true)
    })
})

describe('deleting a reply', () => {
    it('removes only that reply images, not those of the thread or of a reply to it', async () => {
        const thread = await makeThread([up(AUTHOR, 'thread')])
        const reply = await makeReply(thread.id, [up(AUTHOR, 'reply')])
        await makeReply(thread.id, [up(AUTHOR, 'nested')])
        asUser(AUTHOR)

        const res = await call(
            deleteReplyRoute,
            'https://nt.example/api/threads/replies/x',
            reply.id
        )

        expect(res.status).toBe(200)
        expect(bucket!.keys.has(key(AUTHOR, 'reply'))).toBe(false)
        expect(bucket!.keys.has(key(AUTHOR, 'thread'))).toBe(true)
        expect(bucket!.keys.has(key(AUTHOR, 'nested'))).toBe(true)
    })

    it("uses the reply author's id when the thread owner deletes someone else's reply", async () => {
        const thread = await makeThread([up(AUTHOR, 'thread')])
        // OTHER's reply carries OTHER's own file and a file under the thread owner's folder.
        const reply = await makeReply(
            thread.id,
            [up(OTHER, 'othersreply'), up(AUTHOR, 'reply')],
            OTHER
        )
        asUser(AUTHOR)

        const res = await call(
            deleteReplyRoute,
            'https://nt.example/api/threads/replies/x',
            reply.id
        )

        expect(res.status).toBe(200)
        expect(bucket!.keys.has(key(OTHER, 'othersreply'))).toBe(false)
        // Not the reply author's upload: left alone even though the deleter owns that folder.
        expect(bucket!.keys.has(key(AUTHOR, 'reply'))).toBe(true)
    })
})

describe('editing a thread', () => {
    const patch = (id: string, images: string[]) =>
        patchThreadRoute(
            new NextRequest('https://nt.example/api/threads/x', {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ images }),
            }),
            { params: Promise.resolve({ id }) } as never
        )

    it('removes the file of an image the edit dropped and keeps the rest', async () => {
        const thread = await makeThread([up(AUTHOR, 'thread'), up(AUTHOR, 'reply')])
        asUser(AUTHOR)

        const res = await patch(thread.id, [up(AUTHOR, 'reply')])

        expect(res.status).toBe(200)
        expect(bucket!.keys.has(key(AUTHOR, 'thread'))).toBe(false)
        expect(bucket!.keys.has(key(AUTHOR, 'reply'))).toBe(true)
    })

    it('keeps a dropped file that another post still shows', async () => {
        const thread = await makeThread([up(AUTHOR, 'shared')])
        await makeThread([up(AUTHOR, 'shared')])
        asUser(AUTHOR)

        await patch(thread.id, [])

        expect(bucket!.keys.has(key(AUTHOR, 'shared'))).toBe(true)
    })
})

describe('admin removal of a reported post', () => {
    async function report(type: 'thread' | 'reply', contentId: string) {
        const { id } = await createContentReport({
            contentId,
            contentType: type,
            reportedBy: OTHER,
            reporterName: 'Other',
            reason: 'spam',
        })
        signInAs(ADMIN, true)
        return removePOST(
            new NextRequest(`https://nt.example/api/admin/reports/${id}/remove`, {
                method: 'POST',
            }),
            { params: Promise.resolve({ id }) }
        )
    }

    it('removes the thread and reply images', async () => {
        const thread = await makeThread([up(AUTHOR, 'thread')])
        await makeReply(thread.id, [up(AUTHOR, 'reply')])
        await makeReply(thread.id, [up(OTHER, 'othersreply')], OTHER)

        const res = await report('thread', thread.id)

        expect(res.status).toBe(200)
        expect([...bucket!.keys].sort()).toEqual(
            [key(AUTHOR, 'nested'), key(AUTHOR, 'shared'), key(OTHER, 'theirs')].sort()
        )
    })

    it("removes a reported reply's images by the reply author, not the admin", async () => {
        const thread = await makeThread([up(AUTHOR, 'thread')])
        const reply = await makeReply(thread.id, [up(AUTHOR, 'reply')])

        const res = await report('reply', reply.id)

        expect(res.status).toBe(200)
        expect(bucket!.keys.has(key(AUTHOR, 'reply'))).toBe(false)
        expect(bucket!.keys.has(key(AUTHOR, 'thread'))).toBe(true)
    })

    it('still removes the post when the bucket delete fails', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined)
        bucket!.failDelete = true
        const thread = await makeThread([up(AUTHOR, 'thread')])

        const res = await report('thread', thread.id)

        expect(res.status).toBe(200)
        expect(await db.select().from(threads).where(eq(threads.id, thread.id))).toHaveLength(0)
    })
})
