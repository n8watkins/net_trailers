/**
 * @jest-environment node
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { cacheAccountId, planPrune, uploadedBuild } from '../../scripts/build-cache-plan'

const object = (build: string, n: number, day: number, ext = 'cache', size = 100) => ({
    key: `incremental-cache/${build}/${n.toString(16).padStart(64, '0')}.${ext}`,
    size: String(size),
    last_modified: `2026-12-${String(day).padStart(2, '0')}T12:00:00.000Z`,
})

describe('planPrune', () => {
    it('keeps the uploaded build and the newest other one, and removes the rest', () => {
        const plan = planPrune(
            [
                object('old-A', 1, 3),
                object('old-A', 2, 3, 'fetch'),
                object('prev_B', 3, 10),
                object('live-C', 4, 11),
                object('older-D', 5, 5, 'composable', 250),
            ],
            'live-C'
        )
        expect(plan.kept).toEqual(['live-C', 'prev_B'])
        expect([...plan.removed].sort()).toEqual(['old-A', 'older-D'])
        expect(plan.keys).toHaveLength(3)
        expect(plan.bytes).toBe(450)
        expect(plan.keys.some((key) => /live-C|prev_B/.test(key))).toBe(false)
    })

    it('keeps the uploaded build even when older builds have newer entries', () => {
        const plan = planPrune(
            [object('uploaded', 1, 4), object('busy', 2, 12), object('other', 3, 8)],
            'uploaded'
        )
        expect(plan.kept).toEqual(['uploaded', 'busy'])
        expect(plan.removed).toEqual(['other'])
    })

    it('has nothing to remove with one or two builds', () => {
        expect(planPrune([object('live', 1, 1)], 'live').keys).toEqual([])
        expect(planPrune([object('live', 1, 2), object('prev', 2, 1)], 'live').keys).toEqual([])
    })

    it('deletes nothing when the uploaded build is not in the bucket', () => {
        expect(() => planPrune([object('a', 1, 1), object('b', 2, 2)], 'missing')).toThrow(
            /not in the bucket/
        )
    })

    it.each(['next-static/chunks/main.js', 'incremental-cache/notes.txt'])(
        'deletes nothing when it meets %s',
        (key) => {
            const stray = { key, size: '1', last_modified: '2026-12-01T00:00:00.000Z' }
            expect(() => planPrune([object('live', 1, 1), stray], 'live')).toThrow(/unexpected key/)
        }
    )
})

it('reads the account from wrangler.jsonc and refuses a custom cache prefix', () => {
    const config = readFileSync('wrangler.jsonc', 'utf8')
    expect(cacheAccountId(config)).toMatch(/^[0-9a-f]{32}$/)
    expect(() => cacheAccountId('{}')).toThrow(/no account_id/)
    expect(() => cacheAccountId(`${config} NEXT_INC_CACHE_R2_PREFIX`)).toThrow(/default prefix/)
})

it('reads the uploaded build id from the OpenNext cache folder', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'build-cache-'))
    try {
        mkdirSync(path.join(dir, '__fetch', 'abc'), { recursive: true })
        mkdirSync(path.join(dir, 'abc'))
        expect(uploadedBuild(dir)).toBe('abc')
        mkdirSync(path.join(dir, 'def'))
        expect(() => uploadedBuild(dir)).toThrow(/expected one build folder/)
    } finally {
        rmSync(dir, { recursive: true })
    }
})
