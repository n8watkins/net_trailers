import type { Metadata } from 'next'

const SITE = 'NetTrailers'
const MAX_TITLE = 70

/** `<name> - NetTrailers`, with a long name cut so the tab and link previews stay readable. */
export function pageTitle(name: string): string {
    const clean = name.replace(/\s+/g, ' ').trim()
    const short = clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1).trimEnd()}…` : clean
    return `${short} - ${SITE}`
}

/**
 * Metadata for a page about one piece of community content (a ranking, thread or poll).
 * `name` is undefined when the content is missing or private, so nothing about it leaks into
 * the title; the page then shows its own "not found" state.
 */
export function contentMetadata(
    name: string | undefined,
    fallback: string,
    description?: string
): Metadata {
    const title = pageTitle(name ?? fallback)
    return {
        title,
        ...(name && description ? { description } : {}),
        openGraph: { title, siteName: SITE, type: 'article' },
    }
}
