// What the post-deploy check (scripts/check-deploy.ts) looks at, kept apart
// from the network so the tests can run it (__tests__/scripts/deployCheck.test.ts).
// Plain erasable TypeScript: Node runs it with its built-in type stripping.

import { BUILD_HEADER, PUBLIC_PAGES } from '../worker/edgeCache.ts'
import { STATIC_SOURCE_HEADER } from '../worker/staticFallback.ts'

export { BUILD_HEADER, STATIC_SOURCE_HEADER }

/**
 * The pages a signed-out visitor gets from the edge cache (worker/edgeCache.ts):
 * the home page, every listed public page, and one of each kind of public
 * detail page. The sitemap is cached too, but names no build files.
 */
export const CHECKED_PAGES: readonly string[] = [
    '/',
    ...PUBLIC_PAGES.filter((path) => path !== '/sitemap.xml'),
    '/person/287',
    '/genres/movie/28',
]

/**
 * Requests the edge cache never answers, sent with a cookie, and the status
 * each must give. Nearly every real visitor carries a cookie (consent,
 * analytics or a session), and these reach the server's own request handling,
 * which the cached pages above skip. A deploy whose server throws on a cookie
 * header answered 500 here while every cached page still looked fine.
 */
export const COOKIE_PROBES: readonly { path: string; status: number }[] = [
    { path: '/api/health/ai', status: 200 },
    { path: '/deploy-check-no-such-page', status: 404 },
]

/** A cookie no part of the app reads. */
export const PROBE_COOKIE = 'nettrailers-deploy-check=1'

/** What is wrong with one cookie probe's answer, or nothing. */
export function probeProblem(probe: { path: string; status: number }, answered: number): string[] {
    if (answered === probe.status) return []
    return [`${probe.path} sent with a cookie answered ${answered}, expected ${probe.status}`]
}

const STATIC_ASSET = /\/_next\/static\/[^"'\s<>\\)]+/g

/** Every /_next/static path a page names, in its tags and in its inline payload, once each. */
export function staticAssetPaths(html: string): string[] {
    return [...new Set(html.match(STATIC_ASSET) ?? [])].sort()
}

export interface PageAnswer {
    path: string
    status: number
    /** The Worker version that rendered it (BUILD_HEADER), or null. */
    build: string | null
    cacheStatus: string | null
    assets: string[]
}

/**
 * Which build an answer came from. While a deploy spreads, a location still
 * on the previous version rightly answers with its own build ("earlier"); the
 * deploy has spread once every answer is from the deployed one.
 */
export type BuildOrigin = 'deployed' | 'earlier' | 'unstamped'

export function originOf(page: PageAnswer, deployedBuild: string): BuildOrigin {
    if (!page.build) return 'unstamped'
    return page.build === deployedBuild ? 'deployed' : 'earlier'
}

function describe(page: PageAnswer, deployedBuild: string): string {
    const origin = originOf(page, deployedBuild)
    const from =
        origin === 'deployed'
            ? 'deployed build'
            : origin === 'earlier'
              ? `earlier build ${page.build}`
              : 'no build stamp'
    return `${page.path} (${from}, cf-cache-status ${page.cacheStatus ?? 'none'})`
}

/**
 * What is wrong with one answer, at any time: not a 200, no build stamp, no
 * build files at all, or a build file that does not load (the page reaches
 * the visitor without its JavaScript or CSS). A page from an earlier build is
 * not wrong by itself; whether the deploy has finished spreading is judged
 * over rounds (Convergence).
 */
export function problemsWith(
    page: PageAnswer,
    deployedBuild: string,
    assetStatus: ReadonlyMap<string, number>
): string[] {
    const where = describe(page, deployedBuild)
    if (page.status !== 200) return [`${where} answered ${page.status}`]
    const problems: string[] = []
    if (!page.build) problems.push(`${where} has no ${BUILD_HEADER} header`)
    if (page.assets.length === 0) problems.push(`${where} names no /_next/static files`)
    for (const asset of page.assets) {
        const status = assetStatus.get(asset)
        if (status !== 200)
            problems.push(`${where} names ${asset}, which answered ${status ?? 'nothing'}`)
    }
    return problems
}

export interface RoundSummary {
    /** Pages that answered (a page that could not be fetched is a problem instead). */
    pages: number
    fromDeployed: number
    fromEarlier: number
    unstamped: number
    /** The /_next/static files this round's pages name. */
    files: number
    /** Of those, the ones that did not load this round. */
    failedFiles: number
    /**
     * Of those, the ones the Worker answered from R2 (worker/staticFallback.ts)
     * because the answering version's static assets did not have them.
     */
    filesFromR2: number
    /** Every page asked for answered 200 from the deployed build. */
    allDeployed: boolean
    problems: string[]
}

/** One round of the check: where each page came from, and what is wrong with it. */
export function summarizeRound(
    pages: readonly PageAnswer[],
    asked: number,
    deployedBuild: string,
    assetStatus: ReadonlyMap<string, number>,
    fromR2: ReadonlySet<string> = new Set()
): RoundSummary {
    const origins = pages.map((page) => originOf(page, deployedBuild))
    const files = [...new Set(pages.flatMap((page) => page.assets))]
    const count = (origin: BuildOrigin) => origins.filter((o) => o === origin).length
    return {
        pages: pages.length,
        fromDeployed: count('deployed'),
        fromEarlier: count('earlier'),
        unstamped: count('unstamped'),
        files: files.length,
        failedFiles: files.filter((file) => assetStatus.get(file) !== 200).length,
        filesFromR2: files.filter((file) => assetStatus.get(file) === 200 && fromR2.has(file))
            .length,
        allDeployed:
            asked > 0 &&
            pages.length === asked &&
            pages.every((page, i) => origins[i] === 'deployed' && page.status === 200),
        problems: pages.flatMap((page) => problemsWith(page, deployedBuild, assetStatus)),
    }
}

/**
 * The deploy has spread once every page comes from the deployed build in
 * `stableRounds` rounds in a row: a location can still answer from the
 * previous version for a round after the others have moved on.
 */
export class Convergence {
    readonly stableRounds: number
    private streak = 0

    constructor(stableRounds = 2) {
        this.stableRounds = stableRounds
    }

    /** Records one round; true once the deploy counts as spread. */
    record(allDeployed: boolean): boolean {
        this.streak = allDeployed ? this.streak + 1 : 0
        return this.done
    }

    get done(): boolean {
        return this.streak >= this.stableRounds
    }
}
