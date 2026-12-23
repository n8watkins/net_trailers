// Which old builds' caches scripts/prune-build-cache.ts removes from R2.
// No network here, so the tests can cover it (__tests__/scripts/buildCachePlan.test.ts).

import { readdirSync } from 'node:fs'

/**
 * OpenNext's default prefix. The build files under next-static/ in the same
 * bucket (DEPLOYMENT.md, "Build files in R2") are outside it.
 */
export const CACHE_PREFIX = 'incremental-cache/'
const KEY = /^incremental-cache\/([A-Za-z0-9_-]+)\/[0-9a-f]{64}\.(cache|fetch|composable)$/

/** An object as Cloudflare's API lists it. */
export interface ListedObject {
    key: string
    size: string | number
    last_modified: string
}

export interface PrunePlan {
    kept: string[]
    removed: string[]
    keys: string[]
    bytes: number
}

/** The account in wrangler.jsonc. A custom cache prefix is refused: this only knows the default. */
export function cacheAccountId(wranglerConfig: string): string {
    if (wranglerConfig.includes('NEXT_INC_CACHE_R2_PREFIX')) {
        throw new Error('NEXT_INC_CACHE_R2_PREFIX is set; only the default prefix is known')
    }
    const match = /"account_id"\s*:\s*"([0-9a-f]{32})"/.exec(wranglerConfig)
    if (!match) throw new Error('wrangler.jsonc has no account_id')
    return match[1]
}

/** The build id the deploy uploaded: the one folder under .open-next/cache besides __fetch. */
export function uploadedBuild(cacheDir: string): string {
    const ids = readdirSync(cacheDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name !== '__fetch')
        .map((entry) => entry.name)
    if (ids.length !== 1) {
        throw new Error(`expected one build folder in ${cacheDir}, found ${ids.length}`)
    }
    return ids[0]
}

/**
 * The uploaded build and the newest other builds (by their newest object)
 * stay, `keep` builds in all; the rest go. It throws, so nothing is deleted,
 * when the uploaded build is not listed or a key is not in OpenNext's layout.
 */
export function planPrune(objects: ListedObject[], current: string, keep = 2): PrunePlan {
    const builds = new Map<string, { id: string; keys: string[]; bytes: number; newest: string }>()
    for (const object of objects) {
        const id = KEY.exec(object.key)?.[1]
        if (!id) throw new Error(`unexpected key in the cache bucket: ${object.key}`)
        const build = builds.get(id) ?? { id, keys: [], bytes: 0, newest: '' }
        build.keys.push(object.key)
        build.bytes += Number(object.size) || 0
        if (object.last_modified > build.newest) build.newest = object.last_modified
        builds.set(id, build)
    }
    if (!builds.has(current)) {
        throw new Error(`the uploaded build ${current} is not in the bucket; deleting nothing`)
    }
    const others = [...builds.values()]
        .filter((build) => build.id !== current)
        .sort((a, b) => (a.newest < b.newest ? 1 : -1))
    const stay = Math.max(0, keep - 1)
    const removed = others.slice(stay)
    return {
        kept: [current, ...others.slice(0, stay).map((build) => build.id)],
        removed: removed.map((build) => build.id),
        keys: removed.flatMap((build) => build.keys),
        bytes: removed.reduce((sum, build) => sum + build.bytes, 0),
    }
}
