import { useWatchHistoryStore } from '../../stores/watchHistoryStore'
import type { WatchHistoryEntry } from '../../types/watchHistory'

const entry = (i: number): WatchHistoryEntry =>
    ({
        id: `e${i}`,
        contentId: i,
        mediaType: 'movie',
        watchedAt: i,
        content: { id: i, media_type: 'movie' },
    }) as unknown as WatchHistoryEntry

describe('guest watch history cap', () => {
    beforeEach(() => localStorage.clear())

    it('keeps only the 500 most recent entries in localStorage', () => {
        const history = Array.from({ length: 520 }, (_, i) => entry(i + 1))
        useWatchHistoryStore.setState({ history })
        useWatchHistoryStore.getState().saveGuestSession('g1')

        const stored = JSON.parse(
            localStorage.getItem('nettrailer-watch-history_guest_g1') as string
        ).history as WatchHistoryEntry[]
        expect(stored).toHaveLength(500)
        expect(Math.min(...stored.map((e) => e.watchedAt))).toBe(21)
    })

    it('leaves a short history untouched', () => {
        const history = [entry(1), entry(2)]
        useWatchHistoryStore.setState({ history })
        useWatchHistoryStore.getState().saveGuestSession('g2')
        const stored = JSON.parse(
            localStorage.getItem('nettrailer-watch-history_guest_g2') as string
        )
        expect(stored.history).toHaveLength(2)
    })
})
