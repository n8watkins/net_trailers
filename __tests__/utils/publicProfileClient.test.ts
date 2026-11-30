import { loadPublicProfile } from '@/utils/publicProfileClient'

const payload = (profile: Record<string, unknown>) => ({ profile, rankings: [] })

function respond(status: number, body: unknown) {
    return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

describe('loadPublicProfile', () => {
    const fetchMock = jest.fn()

    beforeEach(() => {
        fetchMock.mockReset()
        global.fetch = fetchMock as unknown as typeof fetch
    })

    it('finds a profile by username and returns the account id from the payload', async () => {
        fetchMock.mockResolvedValueOnce(
            respond(200, payload({ displayName: 'NetTrailers Picks', userId: 'nettrailers-picks' }))
        )

        const loaded = await loadPublicProfile('picks')

        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(fetchMock).toHaveBeenCalledWith('/api/public-profile/username/picks')
        expect(loaded.userId).toBe('nettrailers-picks')
        expect(loaded.payload.profile.displayName).toBe('NetTrailers Picks')
    })

    it('falls back to the id lookup when no username matches', async () => {
        fetchMock
            .mockResolvedValueOnce(respond(404, { error: 'User not found' }))
            .mockResolvedValueOnce(respond(200, payload({ displayName: 'Someone' })))

        const loaded = await loadPublicProfile('abc-123')

        expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/public-profile/abc-123')
        // An older payload without the id: the address segment is the id.
        expect(loaded.userId).toBe('abc-123')
    })

    it('throws the API message when neither lookup finds a profile', async () => {
        fetchMock
            .mockResolvedValueOnce(respond(404, { error: 'User not found' }))
            .mockResolvedValueOnce(respond(404, { error: 'User not found' }))

        await expect(loadPublicProfile('nobody')).rejects.toThrow('User not found')
    })

    it('uses the given message when the failure has no body', async () => {
        fetchMock.mockResolvedValueOnce({
            ok: false,
            status: 500,
            json: async () => {
                throw new Error('not json')
            },
        } as unknown as Response)

        await expect(loadPublicProfile('picks', 'Failed to load rankings')).rejects.toThrow(
            'Failed to load rankings'
        )
    })

    it('encodes the address segment', async () => {
        fetchMock.mockResolvedValueOnce(respond(200, payload({ displayName: 'A' })))

        await loadPublicProfile('a/b')

        expect(fetchMock).toHaveBeenCalledWith('/api/public-profile/username/a%2Fb')
    })
})
