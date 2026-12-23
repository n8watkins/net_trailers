// After a deploy: removes the caches of old builds from the OpenNext cache
// bucket (DEPLOYMENT.md, "Old builds' caches").
//
//   node scripts/prune-build-cache.ts [--dry-run]
//
// OpenNext keeps every cached entry under the build that wrote it, and a Worker
// reads only its own build's folder, so each deploy leaves the previous folder
// behind: 122 of them on 2026-12-23. This keeps the build just uploaded and the
// newest other one, which `wrangler rollback` goes back to. It needs
// CLOUDFLARE_API_TOKEN. The deploy workflow runs it with continue-on-error, so
// a failure here never fails a deploy.

import { readFile } from 'node:fs/promises'
import {
    CACHE_PREFIX,
    cacheAccountId,
    type ListedObject,
    planPrune,
    uploadedBuild,
} from './build-cache-plan.ts'
import { cacheBucketName } from './static-upload.ts'

interface ApiAnswer {
    success?: boolean
    errors?: { code: number; message: string }[]
    result?: unknown
    result_info?: { is_truncated?: boolean; cursor?: string }
}

async function api(
    token: string,
    method: 'GET' | 'DELETE',
    url: URL,
    keys?: string[]
): Promise<ApiAnswer> {
    const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: keys ? JSON.stringify(keys) : undefined,
    })
    const answer = (await res.json().catch(() => null)) as ApiAnswer | null
    if (!res.ok || !answer?.success) {
        const errors = (answer?.errors ?? []).map((e) => `${e.code} ${e.message}`).join('; ')
        throw new Error(`${method} ${url.pathname}: HTTP ${res.status} ${errors}`)
    }
    return answer
}

async function main(): Promise<void> {
    const token = process.env.CLOUDFLARE_API_TOKEN
    if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set')
    const config = await readFile('wrangler.jsonc', 'utf8')
    const bucket = cacheBucketName(config)
    const objectsUrl = `https://api.cloudflare.com/client/v4/accounts/${cacheAccountId(config)}/r2/buckets/${bucket}/objects`
    const current = uploadedBuild('.open-next/cache')

    const objects: ListedObject[] = []
    let cursor: string | undefined
    do {
        const url = new URL(objectsUrl)
        url.searchParams.set('prefix', CACHE_PREFIX)
        url.searchParams.set('per_page', '1000')
        if (cursor) url.searchParams.set('cursor', cursor)
        const page = await api(token, 'GET', url)
        objects.push(...(page.result as ListedObject[]))
        cursor = page.result_info?.is_truncated ? page.result_info.cursor : undefined
    } while (cursor)

    const plan = planPrune(objects, current)
    console.log(
        `${bucket}: keeping ${plan.kept.join(', ')} (uploaded: ${current}); ` +
            `${plan.removed.length} old builds, ${plan.keys.length} objects, ` +
            `${(plan.bytes / 1e6).toFixed(1)} MB to remove`
    )
    if (process.argv.includes('--dry-run')) return
    for (let i = 0; i < plan.keys.length; i += 1000) {
        await api(token, 'DELETE', new URL(objectsUrl), plan.keys.slice(i, i + 1000))
    }
    if (plan.keys.length) console.log(`Removed ${plan.keys.length} objects.`)
}

try {
    await main()
} catch (error) {
    console.log(`::warning::Old builds' caches were not removed: ${String(error)}`)
    process.exit(1)
}
