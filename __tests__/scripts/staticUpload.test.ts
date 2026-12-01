/**
 * @jest-environment node
 */

import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
    cacheBucketName,
    listFiles,
    pendingUploads,
    putArguments,
    readUploadedList,
    REFRESH_DAYS,
    uploadAll,
    writeUploadedList,
} from '../../scripts/static-upload'
import { STATIC_PREFIX } from '../../worker/staticFallback'

const DAY = 86_400_000
let root: string

beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'static-upload-'))
})

afterEach(async () => {
    await rm(root, { recursive: true, force: true })
})

async function write(file: string, contents = 'x'): Promise<void> {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, contents)
}

describe('listFiles', () => {
    it('lists nested build files with / separators', async () => {
        const dir = path.join(root, '_next', 'static')
        await write(path.join(dir, 'chunks', 'app', 'page-1.js'))
        await write(path.join(dir, 'chunks', '0abc.css'))
        await write(path.join(dir, 'media', 'font.p.woff2'))
        await write(path.join(dir, 'BUILDID', '_buildManifest.js'))
        expect(await listFiles(dir)).toEqual([
            'BUILDID/_buildManifest.js',
            'chunks/0abc.css',
            'chunks/app/page-1.js',
            'media/font.p.woff2',
        ])
    })
})

describe('cacheBucketName', () => {
    it("reads the OpenNext cache bucket from the project's wrangler.jsonc", () => {
        const config = readFileSync(path.join(__dirname, '..', '..', 'wrangler.jsonc'), 'utf8')
        expect(cacheBucketName(config)).toBe('net-trailers-opennext-cache')
    })

    it('refuses a config without that binding', () => {
        expect(() => cacheBucketName('{ "r2_buckets": [] }')).toThrow()
    })
})

describe('the uploaded list', () => {
    it('round-trips, and a missing or garbled list is empty', async () => {
        const file = path.join(root, 'uploaded.txt')
        expect(await readUploadedList(file)).toEqual(new Map())
        await writeUploadedList(
            file,
            new Map([
                ['chunks/b.js', 2],
                ['chunks/a.js', 1],
            ])
        )
        expect(await readUploadedList(file)).toEqual(
            new Map([
                ['chunks/a.js', 1],
                ['chunks/b.js', 2],
            ])
        )
        await writeFile(file, 'garbage\n\tnot\nchunks/c.js\tsoon\nchunks/d.js\t5\n')
        expect(await readUploadedList(file)).toEqual(new Map([['chunks/d.js', 5]]))
    })
})

describe('pendingUploads', () => {
    it('skips files uploaded recently and uploads new or stale ones', () => {
        const now = 100 * DAY
        const list = new Map([
            ['chunks/recent.js', now - DAY],
            ['chunks/stale.js', now - (REFRESH_DAYS + 1) * DAY],
        ])
        expect(
            pendingUploads(['chunks/new.js', 'chunks/recent.js', 'chunks/stale.js'], list, now)
        ).toEqual(['chunks/new.js', 'chunks/stale.js'])
    })
})

describe('putArguments', () => {
    it('puts the file under the fallback prefix with its content type, remotely', () => {
        expect(putArguments('bucket', 'chunks/app/page-1.js', '/a/_next/static')).toEqual([
            'r2',
            'object',
            'put',
            `bucket/${STATIC_PREFIX}chunks/app/page-1.js`,
            '--file',
            path.join('/a/_next/static', 'chunks', 'app', 'page-1.js'),
            '--content-type',
            'text/javascript',
            '--remote',
        ])
        expect(putArguments('bucket', 'chunks/x.css', '/s')).toContain('text/css')
    })
})

describe('uploadAll', () => {
    it('retries, and reports what never went up without throwing', async () => {
        const calls = new Map<string, number>()
        const result = await uploadAll(
            ['a.js', 'b.js', 'c.js'],
            async (file) => {
                const n = (calls.get(file) ?? 0) + 1
                calls.set(file, n)
                if (file === 'b.js' && n < 2) throw new Error('flaky')
                if (file === 'c.js') throw new Error('')
            },
            2,
            3
        )
        expect(result.uploaded).toEqual(['a.js', 'b.js'])
        expect(result.failed).toEqual([{ file: 'c.js', error: '' }])
        expect(calls.get('c.js')).toBe(3)
    })

    it('keeps no more than the given number of uploads in flight', async () => {
        let inFlight = 0
        let most = 0
        await uploadAll(
            Array.from({ length: 20 }, (_, i) => `${i}.js`),
            async () => {
                inFlight++
                most = Math.max(most, inFlight)
                await new Promise((done) => setTimeout(done, 1))
                inFlight--
            },
            4
        )
        expect(most).toBe(4)
    })
})
