import type { Instrumentation } from 'next'
import { errorSummary, logError, pathOf, safeCode } from './lib/log'

export async function register() {
    // End-to-end tests only (APP_ENV=test): answer TMDB from recorded fixtures.
    if (process.env.APP_ENV === 'test' && process.env.NEXT_RUNTIME === 'nodejs') {
        const { installTmdbFixtures } = await import('./lib/e2eTmdbFixtures')
        installTmdbFixtures()
    }
}

// Errors thrown in pages, route handlers and the proxy: one JSON line with the
// route for Workers Logs. The path drops its query string, which can carry
// codes or state.
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
    logError({
        event: 'unhandled_exception',
        reason: context.routeType,
        route: context.routePath,
        path: pathOf(request.path),
        method: request.method,
        status: 500,
        error: errorSummary(error),
        digest: safeCode((error as { digest?: unknown } | null)?.digest),
    })
}
