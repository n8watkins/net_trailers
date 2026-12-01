// The post-deploy check (DEPLOYMENT.md, "After each deploy"): requests every
// edge-cached public page as a signed-out visitor, round after round, until
// the deploy has spread, and judges what visitors got on the way.
//
// - Problems at any time: a page that is not a 200, has no build stamp, names
//   no /_next/static files, or names one that does not load (the visitor gets
//   it without its JavaScript or CSS); and the two uncached requests with a
//   cookie, sent each round as nearly every real visitor carries one.
// - A page from an earlier build is fine while the deploy spreads: a file
//   the answering version lacks comes from R2 (worker/staticFallback.ts),
//   and each round counts those answers. The deploy has spread once every page comes from the deployed build in
//   --stable rounds in a row; if that has not happened within --limit
//   seconds, that is a failure too (what the 2026-11-25 incident looked like).
//
//   node scripts/check-deploy.ts --build <worker version id> [--base URL]
//       [--settle 15] [--interval 10] [--limit 300] [--stable 2]
//
// The deploy workflow passes the version `wrangler deploy` printed. By hand,
// `npx wrangler deployments status` shows the live one. Read-only: only GETs.

import { appendFileSync } from 'node:fs'
import {
    BUILD_HEADER,
    CHECKED_PAGES,
    COOKIE_PROBES,
    Convergence,
    originOf,
    PROBE_COOKIE,
    probeProblem,
    STATIC_SOURCE_HEADER,
    staticAssetPaths,
    summarizeRound,
} from './deploy-check.ts'
import type { PageAnswer } from './deploy-check.ts'

const USAGE =
    'Usage: node scripts/check-deploy.ts --build <version id> [--base URL] [--settle 15] ' +
    '[--interval 10] [--limit 300] [--stable 2]'
const FLAGS = ['build', 'base', 'settle', 'interval', 'limit', 'stable']

function parseOptions(): Map<string, string> {
    const args = process.argv.slice(2)
    const found = new Map<string, string>()
    for (let i = 0; i < args.length; i += 2) {
        const name = args[i].replace(/^--/, '')
        const value = args[i + 1]
        if (name === 'rounds') {
            console.error(
                '--rounds is gone: the check runs until the deploy has spread, up to --limit seconds.'
            )
            process.exit(2)
        }
        if (
            !args[i].startsWith('--') ||
            !FLAGS.includes(name) ||
            value === undefined ||
            value.startsWith('--')
        ) {
            console.error(USAGE)
            process.exit(2)
        }
        found.set(name, value)
    }
    return found
}

const given = parseOptions()
const build = (given.get('build') ?? '').trim()
const base = (given.get('base') ?? 'https://net-trailers.n8builds.dev').replace(/\/$/, '')
const settleSeconds = Number(given.get('settle') ?? '15')
const intervalSeconds = Number(given.get('interval') ?? '10')
const limitSeconds = Number(given.get('limit') ?? '300')
const stableRounds = Number(given.get('stable') ?? '2')
if (!/^[0-9a-f-]{8,}$/i.test(build)) {
    console.error(`--build must be a Worker version id, got "${build}". ${USAGE}`)
    process.exit(2)
}
for (const [name, value] of [
    ['settle', settleSeconds],
    ['interval', intervalSeconds],
    ['limit', limitSeconds],
] as const) {
    if (!Number.isFinite(value) || value < 0) {
        console.error(`--${name} must be a number of seconds. ${USAGE}`)
        process.exit(2)
    }
}
if (!Number.isInteger(stableRounds) || stableRounds < 1) {
    console.error(`--stable must be a whole number of rounds. ${USAGE}`)
    process.exit(2)
}

// A plain visitor: no cookies, no session, no RSC headers.
const headers = { 'user-agent': 'nettrailers-deploy-check', accept: 'text/html' }
const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))
const started = Date.now()
const elapsed = () => Math.round((Date.now() - started) / 1000)

async function fetchPage(path: string): Promise<PageAnswer> {
    const response = await fetch(`${base}${path}`, { headers, redirect: 'manual' })
    const html = response.status === 200 ? await response.text() : ''
    if (response.status !== 200) await response.body?.cancel()
    return {
        path,
        status: response.status,
        build: response.headers.get(BUILD_HEADER),
        cacheStatus: response.headers.get('cf-cache-status'),
        assets: staticAssetPaths(html),
    }
}

/**
 * The status of each build file named so far. A file that loaded is not
 * fetched again (build files are immutable); one that did not is fetched
 * again each round, so each round's count says what a visitor would get then.
 * `fromR2` holds the files whose loading answer came from the Worker's R2
 * fallback (worker/staticFallback.ts), not the version's own static assets.
 */
const assetStatus = new Map<string, number>()
const fromR2 = new Set<string>()
async function fetchAssets(paths: string[]): Promise<void> {
    const due = paths.filter((path) => assetStatus.get(path) !== 200)
    await Promise.all(
        due.map(async (path) => {
            try {
                const response = await fetch(`${base}${path}`, {
                    headers: { 'user-agent': headers['user-agent'] },
                })
                await response.arrayBuffer()
                assetStatus.set(path, response.status)
                if (response.headers.get(STATIC_SOURCE_HEADER) === 'r2') fromR2.add(path)
                else fromR2.delete(path)
            } catch {
                assetStatus.set(path, 0)
            }
        })
    )
}

/** The uncached requests a visitor with a cookie makes (COOKIE_PROBES). */
async function checkCookieProbes(): Promise<string[]> {
    const problems = await Promise.all(
        COOKIE_PROBES.map(async (probe) => {
            try {
                const response = await fetch(`${base}${probe.path}`, {
                    headers: { 'user-agent': headers['user-agent'], cookie: PROBE_COOKIE },
                    redirect: 'manual',
                })
                await response.body?.cancel()
                return probeProblem(probe, response.status)
            } catch (error) {
                return [`${probe.path} sent with a cookie could not be fetched: ${String(error)}`]
            }
        })
    )
    return problems.flat()
}

/** A line on the run's summary page, when running in GitHub Actions. */
function summaryLine(line: string): void {
    const file = process.env.GITHUB_STEP_SUMMARY
    if (!file) return
    try {
        appendFileSync(file, `${line}\n`)
    } catch {
        // the step log has it too
    }
}

async function main(): Promise<number> {
    console.log(
        `Checking ${CHECKED_PAGES.length} cached pages on ${base} for build ${build}: ` +
            `a round every ${intervalSeconds}s from ${settleSeconds}s on, until every page is ` +
            `from this build in ${stableRounds} rounds in a row, for up to ${limitSeconds}s.`
    )
    await wait(settleSeconds)
    const problems = new Set<string>()
    const convergence = new Convergence(stableRounds)
    let lastPages: PageAnswer[] = []
    let round = 0
    let spreadAfter: number | null = null
    for (;;) {
        round++
        const pages: PageAnswer[] = []
        const answers = await Promise.allSettled(CHECKED_PAGES.map(fetchPage))
        answers.forEach((answer, i) => {
            if (answer.status === 'fulfilled') pages.push(answer.value)
            else problems.add(`${CHECKED_PAGES[i]} could not be fetched: ${String(answer.reason)}`)
        })
        await fetchAssets([...new Set(pages.flatMap((page) => page.assets))])
        const summary = summarizeRound(pages, CHECKED_PAGES.length, build, assetStatus, fromR2)
        const probeProblems = await checkCookieProbes()
        for (const problem of [...summary.problems, ...probeProblems]) problems.add(problem)
        lastPages = pages
        console.log(
            `Round ${round} (+${elapsed()}s): ${summary.fromDeployed} of ${CHECKED_PAGES.length} ` +
                `pages from the deployed build, ${summary.fromEarlier} from an earlier build` +
                (summary.unstamped ? `, ${summary.unstamped} without a stamp` : '') +
                `; ${summary.failedFiles} of ${summary.files} build files failed to load, ` +
                `${summary.filesFromR2} loaded from R2` +
                (probeProblems.length ? `; ${probeProblems.length} cookie requests failed` : '')
        )
        if (convergence.record(summary.allDeployed)) {
            spreadAfter = elapsed()
            break
        }
        if (elapsed() + intervalSeconds > limitSeconds) break
        await wait(intervalSeconds)
    }

    if (spreadAfter !== null) {
        const line =
            `Converged ${spreadAfter}s after the check started (round ${round}): ` +
            `every page from build ${build} in ${stableRounds} rounds in a row; ` +
            `${fromR2.size} build files loaded from R2 along the way.`
        console.log(line)
        summaryLine(`Deploy check: ${line}`)
    } else {
        const behind = lastPages
            .filter((page) => originOf(page, build) !== 'deployed' || page.status !== 200)
            .map(
                (page) =>
                    `${page.path}: ${page.status}, build ${page.build ?? 'none'}, ` +
                    `cf-cache-status ${page.cacheStatus ?? 'none'}`
            )
        problems.add(
            `Did not converge within ${limitSeconds}s. In the last round, ${behind.length} pages ` +
                `were not a 200 from build ${build} (${behind.join('; ')}). Either the deploy ` +
                "has not reached every location, or an earlier build's answer is served where " +
                'this build reads (the 2026-11-25 failure: look for edge_cache_build_mismatch ' +
                'in Workers Logs).'
        )
        summaryLine(`Deploy check: did not converge within ${limitSeconds}s.`)
    }

    if (problems.size === 0) {
        console.log(`OK: no page was broken, and every page is now from build ${build}.`)
        return 0
    }
    console.error(
        `FAILED: visitors got broken answers, or the deploy did not finish spreading ` +
            `(${problems.size} problems):`
    )
    for (const problem of problems) console.error(`- ${problem}`)
    if (process.env.GITHUB_ACTIONS === 'true') {
        console.log(
            `::error::The live site served broken answers, or the deploy did not finish ` +
                `spreading (${problems.size} problems). See this step's log and ` +
                'DEPLOYMENT.md, "After each deploy".'
        )
    }
    summaryLine(`Deploy check FAILED with ${problems.size} problems; see the step log.`)
    return 1
}

process.exit(await main())
