/**
 * @jest-environment node
 */

jest.mock('@/db', () => ({ db: {} }))
jest.mock('@/auth', () => ({ auth: jest.fn().mockResolvedValue(null) }))

import { wantsCollectionUpdates } from '@/lib/jobs/collectionCache'

describe('wantsCollectionUpdates', () => {
    it('is on when nothing is saved', () => {
        expect(wantsCollectionUpdates(undefined)).toBe(true)
        expect(wantsCollectionUpdates(null)).toBe(true)
        expect(wantsCollectionUpdates({})).toBe(true)
    })

    it('is off when in-app notifications are switched off', () => {
        expect(wantsCollectionUpdates({ inApp: false })).toBe(false)
    })

    it('is off when the Collection Updates switch is off', () => {
        expect(
            wantsCollectionUpdates({
                inApp: true,
                types: {
                    collection_update: false,
                    new_release: true,
                    trending_update: true,
                    system: true,
                },
            })
        ).toBe(false)
    })

    it('is on when both switches are on', () => {
        expect(
            wantsCollectionUpdates({
                inApp: true,
                types: {
                    collection_update: true,
                    new_release: false,
                    trending_update: false,
                    system: false,
                },
            })
        ).toBe(true)
    })
})
