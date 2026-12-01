/**
 * @jest-environment node
 */

import {
    contentTypeFor,
    serveStaticFallback,
    STATIC_PREFIX,
    STATIC_SOURCE_HEADER,
    staticKey,
} from '../../worker/staticFallback'

const host = 'https://net-trailers.n8builds.dev'
const at = (path: string, init?: RequestInit) => new Request(`${host}${path}`, init)

interface Stored {
    body: string
    contentType?: string
}

/** An R2 bucket with the given objects; records every key asked for. */
function fakeBucket(objects: Record<string, Stored>, options: { fail?: boolean } = {}) {
    const asked: string[] = []
    const bucket = {
        async get(key: string, getOptions?: { onlyIf?: Headers }) {
            asked.push(key)
            if (options.fail) throw new Error('R2 is down')
            const stored = objects[key]
            if (!stored) return null
            const etag = `"etag-${key.length}"`
            const base = {
                key,
                size: stored.body.length,
                httpEtag: etag,
                writeHttpMetadata(headers: Headers) {
                    if (stored.contentType) headers.set('Content-Type', stored.contentType)
                },
            }
            if (getOptions?.onlyIf?.get('if-none-match') === etag) return base
            return { ...base, body: new Response(stored.body).body! }
        },
    }
    return { bucket: bucket as unknown as R2Bucket, asked }
}

const CHUNK = '/_next/static/chunks/1emdfrbemwnmm.js'
const stored = {
    [`${STATIC_PREFIX}chunks/1emdfrbemwnmm.js`]: {
        body: 'console.log(1)',
        contentType: 'text/javascript',
    },
    [`${STATIC_PREFIX}css/a.css`]: { body: 'a{}' },
    'incremental-cache/build/abc.cache': { body: '<html>a rendered page</html>' },
}

describe('serveStaticFallback', () => {
    it('answers a stored build file with the headers the static assets give it', async () => {
        const { bucket, asked } = fakeBucket(stored)
        const warn = jest.fn()
        const response = await serveStaticFallback(at(CHUNK), bucket, warn)
        expect(response?.status).toBe(200)
        expect(await response?.text()).toBe('console.log(1)')
        expect(response?.headers.get('Content-Type')).toBe('text/javascript')
        expect(response?.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
        expect(response?.headers.get('ETag')).toMatch(/^"etag-/)
        expect(response?.headers.get('X-Content-Type-Options')).toBe('nosniff')
        expect(response?.headers.get(STATIC_SOURCE_HEADER)).toBe('r2')
        expect(asked).toEqual([`${STATIC_PREFIX}chunks/1emdfrbemwnmm.js`])
        expect(warn).not.toHaveBeenCalled()
    })

    it('gives the content type by extension when the object has none', async () => {
        const { bucket } = fakeBucket(stored)
        const response = await serveStaticFallback(at('/_next/static/css/a.css'), bucket, jest.fn())
        expect(response?.headers.get('Content-Type')).toBe('text/css')
    })

    it('answers HEAD without a body', async () => {
        const { bucket } = fakeBucket(stored)
        const response = await serveStaticFallback(at(CHUNK, { method: 'HEAD' }), bucket, jest.fn())
        expect(response?.status).toBe(200)
        expect(response?.headers.get('Content-Length')).toBe('14')
        expect(await response?.text()).toBe('')
    })

    it("answers 304 when the browser's copy is current", async () => {
        const { bucket } = fakeBucket(stored)
        const first = await serveStaticFallback(at(CHUNK), bucket, jest.fn())
        const etag = first!.headers.get('ETag')!
        const again = await serveStaticFallback(
            at(CHUNK, { headers: { 'if-none-match': etag } }),
            bucket,
            jest.fn()
        )
        expect(again?.status).toBe(304)
    })

    it('falls through for a file that is not stored', async () => {
        const { bucket } = fakeBucket(stored)
        expect(
            await serveStaticFallback(at('/_next/static/chunks/missing.js'), bucket, jest.fn())
        ).toBeNull()
    })

    it('ignores other methods and other paths, and never asks R2 for them', async () => {
        const { bucket, asked } = fakeBucket(stored)
        for (const request of [
            at(CHUNK, { method: 'POST', body: 'x' }),
            at(CHUNK, { method: 'DELETE' }),
            at('/'),
            at('/_next/image?url=x'),
            at('/uploads/u/a.png'),
            at('/incremental-cache/build/abc.cache'),
        ]) {
            expect(await serveStaticFallback(request, bucket, jest.fn())).toBeNull()
        }
        expect(asked).toEqual([])
    })

    it('rejects traversal and encoded slashes, so no other key in the bucket is reachable', async () => {
        const { bucket, asked } = fakeBucket(stored)
        for (const path of [
            '/_next/static/..%2F..%2Fincremental-cache/build/abc.cache',
            '/_next/static/%2e%2e/%2e%2e/incremental-cache/build/abc.cache',
            '/_next/static/chunks%2F..%2F..%2Fincremental-cache%2Fbuild%2Fabc.cache',
            '/_next/static/chunks/..%5C..%5Cx.js',
            '/_next/static/',
            '/_next/static//chunks/a.js',
            '/_next/static/chunks/a.js%00',
        ]) {
            expect(await serveStaticFallback(at(path), bucket, jest.fn())).toBeNull()
        }
        // Each key asked for stays under the prefix.
        for (const key of asked) expect(key.startsWith(STATIC_PREFIX)).toBe(true)
    })

    it('falls through and logs when R2 fails', async () => {
        const { bucket } = fakeBucket(stored, { fail: true })
        const warn = jest.fn()
        expect(await serveStaticFallback(at(CHUNK), bucket, warn)).toBeNull()
        expect(warn).toHaveBeenCalledWith({
            event: 'static_fallback_error',
            reason: 'r2_get_failed',
            route: CHUNK,
            error: 'R2 is down',
        })
    })

    it('falls through without a bucket', async () => {
        expect(await serveStaticFallback(at(CHUNK), undefined, jest.fn())).toBeNull()
    })
})

describe('staticKey', () => {
    it('maps plain build file paths under the prefix, nested ones too', () => {
        expect(staticKey('/_next/static/chunks/app/page-9.js')).toBe(
            `${STATIC_PREFIX}chunks/app/page-9.js`
        )
        expect(staticKey('/_next/static/lhtNeURqjiaeO9T7RjaZE/_buildManifest.js')).toBe(
            `${STATIC_PREFIX}lhtNeURqjiaeO9T7RjaZE/_buildManifest.js`
        )
        expect(staticKey('/_next/static/media/font.p.woff2')).toBe(
            `${STATIC_PREFIX}media/font.p.woff2`
        )
    })

    it('refuses dot segments, encoded characters and other paths', () => {
        for (const path of [
            '/_next/static/../x.js',
            '/_next/static/./x.js',
            '/_next/static/chunks/../../x.js',
            '/_next/static/a%2Fb.js',
            '/_next/static/a b.js',
            '/_next/static',
            '/_next/staticx/a.js',
            '/next-static/a.js',
        ]) {
            expect(staticKey(path)).toBeNull()
        }
    })
})

describe('contentTypeFor', () => {
    it('matches what the static assets send', () => {
        expect(contentTypeFor('chunks/a.js')).toBe('text/javascript')
        expect(contentTypeFor('chunks/a.css')).toBe('text/css')
        expect(contentTypeFor('media/f.woff2')).toBe('font/woff2')
        expect(contentTypeFor('x.unknown')).toBe('application/octet-stream')
    })
})
