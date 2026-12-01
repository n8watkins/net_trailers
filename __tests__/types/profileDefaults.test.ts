import { DEFAULT_PROFILE_VISIBILITY, createDefaultProfile } from '@/types/profile'

describe('profile visibility defaults', () => {
    it('keeps every part of a profile private by default', () => {
        expect(Object.values(DEFAULT_PROFILE_VISIBILITY).every((shown) => shown === false)).toBe(
            true
        )
    })

    it('saves the private default on a new profile, as its own copy', () => {
        const profile = createDefaultProfile('user-1', 'person@example.com', 'Person')

        expect(profile.visibility).toEqual(DEFAULT_PROFILE_VISIBILITY)
        expect(profile.visibility).not.toBe(DEFAULT_PROFILE_VISIBILITY)
    })
})
