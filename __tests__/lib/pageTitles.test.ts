import { contentMetadata, pageTitle } from '@/lib/pageTitles'

describe('pageTitle', () => {
    it('adds the site name', () => {
        expect(pageTitle('Heist movies that stick the landing')).toBe(
            'Heist movies that stick the landing - NetTrailers'
        )
    })

    it('collapses whitespace and cuts a long name', () => {
        const title = pageTitle(`  A   very ${'long '.repeat(30)}title `)
        expect(title.endsWith('… - NetTrailers')).toBe(true)
        expect(title.length).toBeLessThanOrEqual(70 + ' - NetTrailers'.length)
        expect(title).not.toMatch(/\s{2,}/)
    })
})

describe('contentMetadata', () => {
    it('uses the content name and description when there is one', () => {
        const meta = contentMetadata('Twists worth protecting', 'Ranking', 'No spoilers.')
        expect(meta.title).toBe('Twists worth protecting - NetTrailers')
        expect(meta.description).toBe('No spoilers.')
        expect(meta.openGraph?.title).toBe('Twists worth protecting - NetTrailers')
    })

    it('falls back to the generic name and leaks nothing when the content is missing', () => {
        const meta = contentMetadata(undefined, 'Ranking', 'private description')
        expect(meta.title).toBe('Ranking - NetTrailers')
        expect(meta.description).toBeUndefined()
    })
})
