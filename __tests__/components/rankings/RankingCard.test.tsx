import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { RankingCard } from '@/components/rankings/RankingCard'
import type { Ranking } from '@/types/rankings'

const push = jest.fn()
const likeRanking = jest.fn()
jest.mock('next/navigation', () => ({
    useRouter: () => ({ push, prefetch: jest.fn() }),
}))
jest.mock('next/image', () => ({
    __esModule: true,
    default: ({ alt }: { alt: string }) => <img alt={alt} />,
}))
jest.mock('@/components/common/Link', () => ({
    __esModule: true,
    default: ({ href, children, ...rest }: Record<string, unknown>) => (
        <a href={String(href)} {...rest}>
            {children as React.ReactNode}
        </a>
    ),
}))
jest.mock('@/stores/rankingStore', () => ({
    useRankingStore: () => ({
        likeRanking,
        unlikeRanking: jest.fn(),
        likes: [],
    }),
}))
jest.mock('@/stores/sessionStore', () => ({
    useSessionStore: (selector: (state: { getUserId: () => string }) => unknown) =>
        selector({ getUserId: () => 'user-1' }),
}))
jest.mock('@/hooks/useAuth', () => ({
    __esModule: true,
    default: () => ({ user: { displayName: 'Tester', email: 't@example.com' } }),
}))

const ranking = {
    id: 'r1',
    userId: 'u2',
    userName: 'Someone',
    userAvatar: null,
    title: 'Top Thrillers',
    rankedItems: [],
    isPublic: true,
    itemCount: 5,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    likes: 3,
    comments: 1,
    views: 10,
    contentIds: [],
    contentTitles: [],
} as unknown as Ranking

describe('RankingCard keyboard behaviour', () => {
    beforeEach(() => {
        push.mockClear()
        likeRanking.mockClear()
    })

    it('is reachable with Tab and named after the ranking', () => {
        render(<RankingCard ranking={ranking} />)
        const card = screen.getByRole('link', { name: 'Open ranking: Top Thrillers' })
        expect(card).toHaveAttribute('tabindex', '0')
    })

    it.each(['Enter', ' '])('opens the ranking on the %j key', (key) => {
        render(<RankingCard ranking={ranking} />)
        const card = screen.getByRole('link', { name: 'Open ranking: Top Thrillers' })
        fireEvent.keyDown(card, { key })
        expect(push).toHaveBeenCalledWith('/rankings/r1')
    })

    it('ignores other keys', () => {
        render(<RankingCard ranking={ranking} />)
        const card = screen.getByRole('link', { name: 'Open ranking: Top Thrillers' })
        fireEvent.keyDown(card, { key: 'a' })
        expect(push).not.toHaveBeenCalled()
    })

    it('leaves Enter on the like button to the button, not the card', () => {
        render(<RankingCard ranking={ranking} />)
        const like = screen.getByRole('button', { name: 'Like this ranking' })
        fireEvent.keyDown(like, { key: 'Enter' })
        expect(push).not.toHaveBeenCalled()
    })

    it('keeps the author link a separate tab stop', () => {
        render(<RankingCard ranking={{ ...ranking, authorProfilePublic: true }} />)
        expect(screen.getByRole('link', { name: /Someone/ })).toHaveAttribute('href', '/users/u2')
    })
})

describe('RankingCard author name', () => {
    it('is plain text when the author profile is not public', () => {
        render(<RankingCard ranking={ranking} />)
        expect(screen.getByText('Someone')).toBeInTheDocument()
        expect(screen.queryByRole('link', { name: /Someone/ })).toBeNull()
    })

    it('links to the profile when the author profile is public', () => {
        render(<RankingCard ranking={{ ...ranking, authorProfilePublic: true }} />)
        expect(screen.getByRole('link', { name: /Someone/ })).toHaveAttribute('href', '/users/u2')
    })
})
