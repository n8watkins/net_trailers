/**
 * @jest-environment node
 */

import { _INTERNAL_filterQueryParams as filterQueryParams } from '@sentry/core'

import { SENTRY_DATA_COLLECTION } from '../../lib/sentryDataCollection'

describe('SENTRY_DATA_COLLECTION query strings', () => {
    const filtered = (query: string) =>
        filterQueryParams(query, SENTRY_DATA_COLLECTION.urlQueryParams as never)

    it('hides the sign-in token, the email address and the callback address', () => {
        expect(
            filtered(
                'token=abc123&email=someone%40example.com&callbackUrl=%2Fprivate&page=2&identifier=a%40b.c'
            )
        ).toBe(
            'token=[Filtered]&email=[Filtered]&callbackUrl=[Filtered]&page=2&identifier=[Filtered]'
        )
    })

    it('keeps ordinary parameters', () => {
        expect(filtered('q=alien&page=2')).toBe('q=alien&page=2')
    })
})
