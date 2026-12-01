// Before a deploy: copies this build's /_next/static files to R2, under
// next-static/ in the OpenNext cache bucket, so the Worker's fallback
// (worker/staticFallback.ts) can serve them to a page of this build whatever
// version answers the request (DEPLOYMENT.md, "Build files in R2").
//
//   node scripts/upload-static-files.ts --list <file> [--assets .open-next/assets]
//       [--concurrency 8]
//
// Uploads with `wrangler r2 object put --remote`, which needs
// CLOUDFLARE_API_TOKEN. Files in --list (kept between runs by the deploy
// workflow) are skipped unless they were uploaded more than REFRESH_DAYS ago;
// the list gains every file uploaded now. A missing list means uploading
// everything, which is safe: the files never change. The deploy workflow runs
// this with continue-on-error, so a failure here never stops a deploy.

import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import {
    cacheBucketName,
    listFiles,
    pendingUploads,
    putArguments,
    readUploadedList,
    STATIC_SUBDIR,
    uploadAll,
    writeUploadedList,
} from './static-upload.ts'

const run = promisify(execFile)
const USAGE =
    'Usage: node scripts/upload-static-files.ts --list <file> [--assets .open-next/assets] ' +
    '[--concurrency 8]'
const FLAGS = new Set(['list', 'assets', 'concurrency'])

function options(): Map<string, string> {
    const args = process.argv.slice(2)
    const found = new Map<string, string>()
    for (let i = 0; i < args.length; i += 2) {
        const name = args[i]?.replace(/^--/, '')
        const value = args[i + 1]
        if (!args[i]?.startsWith('--') || !FLAGS.has(name) || value === undefined) {
            console.error(USAGE)
            process.exit(2)
        }
        found.set(name, value)
    }
    return found
}

const given = options()
const listFile = given.get('list')
const assetsDir = given.get('assets') ?? '.open-next/assets'
const concurrency = Number(given.get('concurrency') ?? '8')
if (!listFile || !Number.isInteger(concurrency) || concurrency < 1) {
    console.error(USAGE)
    process.exit(2)
}

function warn(message: string): void {
    console.log(`::warning::${message}`)
}

async function main(): Promise<number> {
    const bucket = cacheBucketName(await readFile('wrangler.jsonc', 'utf8'))
    const staticDir = path.join(assetsDir, STATIC_SUBDIR)
    const files = await listFiles(staticDir)
    if (files.length === 0) throw new Error(`${staticDir} has no files`)
    const list = await readUploadedList(listFile!)
    const now = Date.now()
    const pending = pendingUploads(files, list, now)
    console.log(
        `${files.length} build files; ${files.length - pending.length} already in R2 ` +
            `(from the list of ${list.size} uploaded by earlier runs), ${pending.length} to upload ` +
            `to ${bucket}/next-static/.`
    )
    const wrangler = path.join('node_modules', '.bin', 'wrangler')
    const result = await uploadAll(
        pending,
        async (file) => {
            try {
                await run(wrangler, putArguments(bucket, file, staticDir), {
                    timeout: 120_000,
                    maxBuffer: 4 * 1024 * 1024,
                })
            } catch (error) {
                const stderr = (error as { stderr?: string }).stderr ?? ''
                throw new Error(stderr.trim().split('\n').slice(-3).join(' ') || String(error))
            }
        },
        concurrency
    )
    for (const file of result.uploaded) list.set(file, now)
    await writeUploadedList(listFile!, list)
    console.log(
        `Uploaded ${result.uploaded.length} files in ${Math.round((Date.now() - now) / 1000)}s.`
    )
    if (result.failed.length === 0) return 0
    for (const { file, error } of result.failed) console.log(`- ${file}: ${error}`)
    warn(
        `${result.failed.length} build files did not reach R2. The deploy goes ahead; pages of ` +
            'this build that reach a version without these files can miss them (DEPLOYMENT.md).'
    )
    return 1
}

try {
    process.exit(await main())
} catch (error) {
    warn(
        `Could not upload the build files to R2 (${String(error)}). The deploy goes ahead ` +
            "without this build's files in R2."
    )
    process.exit(1)
}
