/**
 * Every build's /_next/static files, whichever Worker version answers.
 *
 * Each Worker version serves only the static files uploaded with it, and a
 * deploy takes a while to reach every location
 * (https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/).
 * Meanwhile a page rendered by one version can ask another version for its
 * files: the previous build's page reaching the new version, or the new
 * build's page reaching a location still on the previous version. A tab left
 * open for days asks for its lazy chunks long after its build was replaced.
 *
 * So the deploy workflow copies each build's /_next/static files into R2
 * (scripts/upload-static-files.ts), under STATIC_PREFIX in the OpenNext cache
 * bucket, before the build goes live. Static assets are served before the
 * Worker runs; a file the selected version does not have reaches the Worker
 * ("a missing asset goes to the selected version's fetch() handler"), and is
 * answered here from R2. The files are content-hashed (or under a folder
 * named by the build id), so one key never holds two different files.
 *
 * Only keys under STATIC_PREFIX are ever read, from paths of plain file-name
 * characters: OpenNext's own entries in the bucket (incremental-cache/...,
 * which can hold rendered pages) are out of reach. Kept free of imports so the
 * upload script can share STATIC_PREFIX and the content types.
 */

/** The R2 key prefix the deploy uploads to; nothing else writes under it. */
export const STATIC_PREFIX = 'next-static/'

/** Marks an answer from R2, so the post-deploy check can count them. */
export const STATIC_SOURCE_HEADER = 'X-NetTrailers-Static'

const URL_PREFIX = '/_next/static/'

/** One or more path segments of plain file-name characters; no "." or ".." segment. */
const SAFE_PATH = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[A-Za-z0-9_~.-]+(?:\/[A-Za-z0-9_~.-]+)*$/

/** The R2 key for a request path, or null when it is not a plain /_next/static file path. */
export function staticKey(pathname: string): string | null {
    if (!pathname.startsWith(URL_PREFIX)) return null
    const rest = pathname.slice(URL_PREFIX.length)
    if (!SAFE_PATH.test(rest)) return null
    return `${STATIC_PREFIX}${rest}`
}

/**
 * What Workers Static Assets sends for these files, by extension. The upload
 * sets it on each object; this is the fallback for an object without one.
 */
export const STATIC_CONTENT_TYPES: Readonly<Record<string, string>> = {
    js: 'text/javascript',
    mjs: 'text/javascript',
    css: 'text/css',
    json: 'application/json',
    map: 'application/json',
    txt: 'text/plain',
    html: 'text/html',
    wasm: 'application/wasm',
    woff: 'font/woff',
    woff2: 'font/woff2',
    ttf: 'font/ttf',
    otf: 'font/otf',
    eot: 'application/vnd.ms-fontobject',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    avif: 'image/avif',
    ico: 'image/x-icon',
    mp4: 'video/mp4',
    webm: 'video/webm',
}

export function contentTypeFor(path: string): string {
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
    return STATIC_CONTENT_TYPES[extension] ?? 'application/octet-stream'
}

/** What public/_headers gives /_next/static/* when the assets serve them. */
const IMMUTABLE = 'public, max-age=31536000, immutable'

export type StaticFallbackWarn = (fields: {
    event: string
    reason: string
    route: string
    error: string
}) => void

/**
 * The file from R2 for a GET or HEAD of a /_next/static path that the static
 * assets did not have, or null to carry on as before (the 404 in
 * cheapAnswer). An R2 error is logged and also gives null.
 */
export async function serveStaticFallback(
    request: Request,
    bucket: R2Bucket | undefined,
    warn: StaticFallbackWarn
): Promise<Response | null> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null
    const { pathname } = new URL(request.url)
    const key = staticKey(pathname)
    if (!key || !bucket) return null
    let object: R2Object | R2ObjectBody | null
    try {
        object = await bucket.get(key, { onlyIf: request.headers })
    } catch (error) {
        warn({
            event: 'static_fallback_error',
            reason: 'r2_get_failed',
            route: pathname,
            error: error instanceof Error ? error.message : String(error),
        })
        return null
    }
    if (!object) return null
    const headers = new Headers()
    object.writeHttpMetadata(headers)
    if (!headers.has('Content-Type')) headers.set('Content-Type', contentTypeFor(pathname))
    headers.set('ETag', object.httpEtag)
    headers.set('Cache-Control', IMMUTABLE)
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set(STATIC_SOURCE_HEADER, 'r2')
    // A conditional request whose condition failed: the browser's copy is current.
    if (!('body' in object)) return new Response(null, { status: 304, headers })
    if (request.method === 'HEAD') {
        object.body.cancel().catch(() => undefined)
        headers.set('Content-Length', String(object.size))
        return new Response(null, { headers })
    }
    return new Response(object.body, { headers })
}
