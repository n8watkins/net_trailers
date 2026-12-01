/**
 * @jest-environment node
 */

import {
    BUILD_HEADER,
    CHECKED_PAGES,
    COOKIE_PROBES,
    Convergence,
    originOf,
    probeProblem,
    problemsWith,
    staticAssetPaths,
    summarizeRound,
    type PageAnswer,
} from '../../scripts/deploy-check'
import { mayUseEdgeCache, PUBLIC_PAGES } from '../../worker/edgeCache'

const BUILD = '0fec2c73-1a7c-4af0-8cb9-f9771870ab05'
const OLD = 'c72ad127-8efa-41df-a3a1-9a3430f150fc'
const host = 'net-trailers.n8builds.dev'

describe('CHECKED_PAGES', () => {
    it('covers the home page and every cached public page a visitor can open', () => {
        expect(CHECKED_PAGES).toContain('/')
        for (const path of PUBLIC_PAGES.filter((p) => p !== '/sitemap.xml')) {
            expect(CHECKED_PAGES).toContain(path)
        }
        for (const path of CHECKED_PAGES) {
            expect(mayUseEdgeCache(new Request(`https://${host}${path}`), host)).toBe(true)
        }
    })
})

describe('staticAssetPaths', () => {
    it('finds the build files in tags and in the inline payload, once each', () => {
        const html = [
            '<link rel="stylesheet" href="/_next/static/css/a1b2.css" data-precedence="next"/>',
            '<script src="/_next/static/chunks/webpack-1.js" async=""></script>',
            '<script>self.__next_f.push([1,"2:I[\\"/_next/static/chunks/app/page-9.js\\"]"])</script>',
            '<script src="/_next/static/chunks/webpack-1.js"></script>',
            '<img src="/_next/image?url=%2Fposter.jpg&w=640"/>',
        ].join('')
        expect(staticAssetPaths(html)).toEqual([
            '/_next/static/chunks/app/page-9.js',
            '/_next/static/chunks/webpack-1.js',
            '/_next/static/css/a1b2.css',
        ])
    })
})

describe('problemsWith', () => {
    const answer = (fields: Partial<PageAnswer>): PageAnswer => ({
        path: '/',
        status: 200,
        build: BUILD,
        cacheStatus: 'HIT',
        assets: ['/_next/static/chunks/a.js', '/_next/static/css/b.css'],
        ...fields,
    })
    const loaded = new Map([
        ['/_next/static/chunks/a.js', 200],
        ['/_next/static/css/b.css', 200],
    ])

    it('passes a complete page from the deployed build', () => {
        expect(problemsWith(answer({}), BUILD, loaded)).toEqual([])
    })

    it("passes an earlier build's page whose files load (from R2 if need be)", () => {
        expect(problemsWith(answer({ build: OLD }), BUILD, loaded)).toEqual([])
        expect(originOf(answer({ build: OLD }), BUILD)).toBe('earlier')
    })

    it("flags an earlier build's page with files that are gone (2026-12-01)", () => {
        const gone = new Map([...loaded, ['/_next/static/chunks/old.js', 404]])
        const problems = problemsWith(
            answer({ build: OLD, assets: ['/_next/static/chunks/old.js'] }),
            BUILD,
            gone
        )
        expect(problems).toEqual([
            `/ (earlier build ${OLD}, cf-cache-status HIT) names /_next/static/chunks/old.js, which answered 404`,
        ])
    })

    it("flags the deployed build's page with one of its own files missing", () => {
        const missing = new Map([...loaded, ['/_next/static/css/b.css', 404]])
        expect(problemsWith(answer({ cacheStatus: null }), BUILD, missing)).toEqual([
            '/ (deployed build, cf-cache-status none) names /_next/static/css/b.css, which answered 404',
        ])
    })

    it('flags a page with no build stamp, no build files, or another status', () => {
        expect(problemsWith(answer({ build: null }), BUILD, loaded)).toEqual([
            `/ (no build stamp, cf-cache-status HIT) has no ${BUILD_HEADER} header`,
        ])
        expect(problemsWith(answer({ assets: [] }), BUILD, loaded)).toEqual([
            '/ (deployed build, cf-cache-status HIT) names no /_next/static files',
        ])
        expect(problemsWith(answer({ status: 307 }), BUILD, loaded)).toEqual([
            '/ (deployed build, cf-cache-status HIT) answered 307',
        ])
    })
})

describe('summarizeRound', () => {
    const page = (path: string, build: string | null, assets: string[]): PageAnswer => ({
        path,
        status: 200,
        build,
        cacheStatus: 'MISS',
        assets,
    })
    const status = new Map([
        ['/_next/static/chunks/new.js', 200],
        ['/_next/static/chunks/old.js', 200],
        ['/_next/static/chunks/gone.js', 404],
    ])

    it('counts pages by build and the files that failed to load', () => {
        const summary = summarizeRound(
            [
                page('/', BUILD, ['/_next/static/chunks/new.js']),
                page('/search', OLD, ['/_next/static/chunks/old.js']),
                page('/terms', OLD, [
                    '/_next/static/chunks/old.js',
                    '/_next/static/chunks/gone.js',
                ]),
            ],
            3,
            BUILD,
            status,
            // gone.js came from R2 once but failed this round: not counted as loaded.
            new Set(['/_next/static/chunks/old.js', '/_next/static/chunks/gone.js'])
        )
        expect(summary).toMatchObject({
            pages: 3,
            fromDeployed: 1,
            fromEarlier: 2,
            unstamped: 0,
            files: 3,
            failedFiles: 1,
            filesFromR2: 1,
            allDeployed: false,
        })
        expect(summary.problems).toEqual([
            `/terms (earlier build ${OLD}, cf-cache-status MISS) names /_next/static/chunks/gone.js, which answered 404`,
        ])
    })

    it('counts as all deployed only when every page asked for answered from the deployed build', () => {
        const pages = [page('/', BUILD, ['/_next/static/chunks/new.js'])]
        expect(summarizeRound(pages, 1, BUILD, status).allDeployed).toBe(true)
        // A page that could not be fetched at all.
        expect(summarizeRound(pages, 2, BUILD, status).allDeployed).toBe(false)
        expect(summarizeRound([{ ...pages[0], status: 500 }], 1, BUILD, status).allDeployed).toBe(
            false
        )
        expect(summarizeRound([], 0, BUILD, status).allDeployed).toBe(false)
    })
})

describe('Convergence', () => {
    it('needs every page from the deployed build in two rounds in a row', () => {
        const convergence = new Convergence(2)
        expect(convergence.record(false)).toBe(false)
        expect(convergence.record(true)).toBe(false)
        // A location flipped back for a round (seen on 2026-12-01).
        expect(convergence.record(false)).toBe(false)
        expect(convergence.record(true)).toBe(false)
        expect(convergence.record(true)).toBe(true)
        expect(convergence.done).toBe(true)
    })
})

describe('cookie probes', () => {
    it('only uses requests the edge cache never answers', () => {
        for (const probe of COOKIE_PROBES) {
            const request = new Request(`https://${host}${probe.path}`)
            expect(mayUseEdgeCache(request, host)).toBe(false)
        }
    })

    it('passes the expected status and flags a server error', () => {
        const probe = { path: '/api/health/ai', status: 200 }
        expect(probeProblem(probe, 200)).toEqual([])
        expect(probeProblem(probe, 500)).toEqual([
            '/api/health/ai sent with a cookie answered 500, expected 200',
        ])
    })
})
