import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import CreateListSection from '../../../components/modals/list-selection/CreateListSection'

describe('CreateListSection', () => {
    it('shows the New Collection action in the site brand red, not blue', () => {
        const onNewCollection = jest.fn()
        render(
            <CreateListSection
                isGuest={false}
                onSignIn={jest.fn()}
                onNewCollection={onNewCollection}
            />
        )
        const button = screen.getByRole('button', { name: /new collection/i })
        expect(button.className).toContain('bg-brand-500')
        expect(button.className).toContain('hover:bg-brand-400')
        expect(button.className).not.toMatch(/blue/)
        fireEvent.click(button)
        expect(onNewCollection).toHaveBeenCalledTimes(1)
    })
})
