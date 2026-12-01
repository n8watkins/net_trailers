/**
 * @jest-environment node
 */

import { withoutForwardedHost } from '../../worker/canonical'

describe('withoutForwardedHost', () => {
    it('drops a visitor-supplied X-Forwarded-Host and keeps the rest', async () => {
        const request = new Request('https://net-trailers.n8builds.dev/api/x?a=1', {
            method: 'POST',
            body: 'payload',
            headers: {
                'x-forwarded-host': 'evil.example',
                origin: 'https://evil.example',
                'x-keep': '1',
            },
        })
        const clean = withoutForwardedHost(request)
        expect(clean.headers.has('x-forwarded-host')).toBe(false)
        expect(clean.headers.get('origin')).toBe('https://evil.example')
        expect(clean.headers.get('x-keep')).toBe('1')
        expect(clean.url).toBe(request.url)
        expect(clean.method).toBe('POST')
        expect(await clean.text()).toBe('payload')
    })

    it('returns the same request when there is nothing to drop', () => {
        const request = new Request('http://localhost:3000/')
        expect(withoutForwardedHost(request)).toBe(request)
    })
})
