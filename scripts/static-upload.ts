// Copies a build's /_next/static files to R2 before the deploy, where the
// Worker's fallback finds them whatever version answers
// (worker/staticFallback.ts, DEPLOYMENT.md "Build files in R2"). The CLI is
// scripts/upload-static-files.ts; the tests are __tests__/scripts/staticUpload.test.ts.
// Plain erasable TypeScript: Node runs it with its built-in type stripping.

import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { contentTypeFor, STATIC_PREFIX } from '../worker/staticFallback.ts'

/** Where Next's build files live inside the OpenNext assets directory. */
export const STATIC_SUBDIR = path.join('_next', 'static')

/**
 * A file uploaded longer ago than this is uploaded again, so its object in R2
 * is never older than about this many days while a build still uses it. A
 * lifecycle rule that deletes older objects (DEPLOYMENT.md) then never removes
 * a file the live build names, as long as it allows well over this.
 */
export const REFRESH_DAYS = 7
const DAY_MS = 86_400_000

/** Every regular file under a directory, as /-separated paths relative to it. */
export async function listFiles(dir: string): Promise<string[]> {
    const files: string[] = []
    async function walk(relative: string): Promise<void> {
        const entries = await readdir(path.join(dir, relative), { withFileTypes: true })
        for (const entry of entries) {
            const child = relative ? `${relative}/${entry.name}` : entry.name
            if (entry.isDirectory()) await walk(child)
            else if (entry.isFile()) files.push(child)
        }
    }
    await walk('')
    return files.sort()
}

/** The bucket of the NEXT_INC_CACHE_R2_BUCKET binding in wrangler.jsonc. */
export function cacheBucketName(wranglerConfig: string): string {
    const match =
        /"binding"\s*:\s*"NEXT_INC_CACHE_R2_BUCKET"\s*,\s*"bucket_name"\s*:\s*"([a-z0-9-]+)"/.exec(
            wranglerConfig
        )
    if (!match) throw new Error('wrangler.jsonc has no NEXT_INC_CACHE_R2_BUCKET bucket_name')
    return match[1]
}

/** What earlier runs uploaded: file path to upload time (epoch ms). */
export type UploadedList = Map<string, number>

/** Reads the list kept between runs; a missing or unreadable list is an empty one. */
export async function readUploadedList(file: string): Promise<UploadedList> {
    let text: string
    try {
        text = await readFile(file, 'utf8')
    } catch {
        return new Map()
    }
    const list: UploadedList = new Map()
    for (const line of text.split('\n')) {
        const [file, at] = line.split('\t')
        const time = Number(at)
        if (file && Number.isFinite(time)) list.set(file, time)
    }
    return list
}

export async function writeUploadedList(file: string, list: UploadedList): Promise<void> {
    const lines = [...list].sort(([a], [b]) => a.localeCompare(b)).map(([f, t]) => `${f}\t${t}`)
    await writeFile(file, lines.length ? `${lines.join('\n')}\n` : '')
}

/** The files to upload: not in the list, or uploaded more than REFRESH_DAYS ago. */
export function pendingUploads(
    files: readonly string[],
    list: UploadedList,
    now: number
): string[] {
    return files.filter((file) => {
        const at = list.get(file)
        return at === undefined || now - at > REFRESH_DAYS * DAY_MS
    })
}

/** The arguments to `wrangler r2 object put` for one file. */
export function putArguments(bucket: string, file: string, staticDir: string): string[] {
    return [
        'r2',
        'object',
        'put',
        `${bucket}/${STATIC_PREFIX}${file}`,
        '--file',
        path.join(staticDir, ...file.split('/')),
        '--content-type',
        contentTypeFor(file),
        '--remote',
    ]
}

export interface UploadResult {
    uploaded: string[]
    failed: { file: string; error: string }[]
}

/**
 * Uploads each file with `put`, `concurrency` at a time, trying each up to
 * `attempts` times. Never throws: what failed is in the result.
 */
export async function uploadAll(
    files: readonly string[],
    put: (file: string) => Promise<void>,
    concurrency = 8,
    attempts = 3
): Promise<UploadResult> {
    const result: UploadResult = { uploaded: [], failed: [] }
    const queue = [...files]
    async function worker(): Promise<void> {
        for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
            let lastError: string | null = null
            for (let attempt = 1; attempt <= Math.max(1, attempts); attempt++) {
                try {
                    await put(file)
                    lastError = null
                    break
                } catch (error) {
                    lastError = error instanceof Error ? error.message : String(error)
                }
            }
            if (lastError === null) result.uploaded.push(file)
            else result.failed.push({ file, error: lastError })
        }
    }
    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker))
    result.uploaded.sort()
    return result
}
