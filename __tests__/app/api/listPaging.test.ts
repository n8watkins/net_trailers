/**
 * @jest-environment node
 *
 * A negative limit must not reach SQLite (where it means "no limit") on the
 * public list routes. Real in-memory libSQL and the real routes.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { db } from '@/db'
import { threads, polls, users } from '@/db/schema'
import { clampLimit, clampOffset, parsePagination } from '@/lib/pagination'

import { GET as pollsGET } from '@/app/api/polls/route'
import { GET as threadsGET } from '@/app/api/threads/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const now = Date.now()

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
    await db.insert(users).values({ id: 'u1', email: 'u1@example.com', name: 'U' })
    await db.insert(threads).values(
        Array.from({ length: 105 }, (_, i) => ({
            id: `t${i}`,
            userId: 'u1',
            userName: 'U',
            title: `Thread ${i}`,
            content: 'body',
            category: 'general',
            createdAt: now + i,
            updatedAt: now + i,
        }))
    )
    await db.insert(polls).values(
        Array.from({ length: 55 }, (_, i) => ({
            id: `p${i}`,
            userId: 'u1',
            userName: 'U',
            question: `Poll ${i}`,
            options: [],
            category: 'general',
            createdAt: now + i,
        })) as never
    )
})

const get = (route: typeof threadsGET, url: string) => route(new NextRequest(url))

describe('public list routes', () => {
    it('threads: limit=-1 is clamped, not unlimited', async () => {
        const res = await get(threadsGET, 'https://nt.example/api/threads?limit=-1')
        const body = await res.json()
        const list = body.threads ?? body.data ?? body
        expect(list.length).toBe(1)
    })

    it('threads: a normal request still pages', async () => {
        const body = await (
            await get(threadsGET, 'https://nt.example/api/threads?limit=10&offset=5')
        ).json()
        expect((body.threads ?? body.data).length).toBe(10)
    })

    it('polls: limit=-1 is clamped, not unlimited', async () => {
        const res = await get(pollsGET, 'https://nt.example/api/polls?limit=-1')
        const body = await res.json()
        expect(body.polls.length).toBe(1)
    })
})

describe('pagination helpers', () => {
    it('clamps limit to 1..max and handles junk', () => {
        expect(clampLimit('-1', 20, 100)).toBe(1)
        expect(clampLimit('0', 20, 100)).toBe(1)
        expect(clampLimit('5000', 20, 100)).toBe(100)
        expect(clampLimit('abc', 20, 100)).toBe(20)
        expect(clampLimit('Infinity', 20, 100)).toBe(20)
        expect(clampLimit(null, 20, 100)).toBe(20)
        expect(clampLimit('', 20, 100)).toBe(20)
        expect(clampLimit('7.9', 20, 100)).toBe(7)
        expect(clampLimit(null, 500, 100)).toBe(100)
    })

    it('clamps offset to >= 0', () => {
        expect(clampOffset('-5')).toBe(0)
        expect(clampOffset('abc')).toBe(0)
        expect(clampOffset(null)).toBe(0)
        expect(clampOffset('30')).toBe(30)
    })

    it('parses both from search params', () => {
        expect(parsePagination(new URLSearchParams('limit=-3&offset=-9'), 20, 50)).toEqual({
            limit: 1,
            offset: 0,
        })
    })
})
