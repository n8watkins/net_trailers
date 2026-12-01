/**
 * Brand constants shared by every email: addresses, links, colours, fonts.
 * The palette is the site's: near-black page, a slightly lighter card, Netflix
 * red accents. Dark is the default; a light variant applies only where the mail
 * client reports `prefers-color-scheme: light` (see layout.tsx).
 */

/** The site's one public address (wrangler.jsonc PUBLIC_URL). */
export function siteUrl(): string {
    return (process.env.PUBLIC_URL || 'https://net-trailers.n8builds.dev').replace(/\/$/, '')
}

export const PORTFOLIO_PROJECT_URL = 'https://portfolio.n8builds.dev/projects/net-trailers'
export const N8BUILDS_URL = 'https://n8builds.dev'

/** A stable, long-cached copy of the mark (public/_headers). */
export function logoUrl(): string {
    return `${siteUrl()}/email/nettrailers-mark-96.png`
}

/** The n8builds icon, absolute and long-cached like the mark (emails cannot use relative URLs). */
export function n8buildsMarkUrl(): string {
    return `${siteUrl()}/email/n8builds-mark-48.png`
}

export const COLORS = {
    dark: {
        page: '#0a0a0a',
        card: '#141414',
        panel: '#1c1c1c',
        border: '#2a2a2a',
        ink: '#ffffff',
        body: '#d4d4d8',
        subtle: '#a1a1aa',
        link: '#ff5a61',
        net: '#ffffff',
        trailers: '#ff5a61',
    },
    light: {
        page: '#f4f4f5',
        card: '#ffffff',
        panel: '#fafafa',
        border: '#e4e4e7',
        ink: '#18181b',
        body: '#3f3f46',
        subtle: '#71717a',
        link: '#b8070f',
        net: '#18181b',
        trailers: '#e50914',
    },
    accent: '#e50914',
    onAccent: '#ffffff',
} as const

export const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
export const BRAND_FONT = `'Lexend','Lexend Deca',${SANS}`
