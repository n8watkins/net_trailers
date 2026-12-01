import { render } from '@testing-library/react'

import { CookieIcon, DashedCircleIcon, SpinnerIcon } from '@/components/common/icons'

describe('hand-drawn icons', () => {
    it.each([
        ['CookieIcon', CookieIcon],
        ['SpinnerIcon', SpinnerIcon],
        ['DashedCircleIcon', DashedCircleIcon],
    ])('%s renders an svg that takes className and aria-hidden', (_name, Icon) => {
        const { container } = render(<Icon aria-hidden className="size-4 animate-spin" />)
        const svg = container.querySelector('svg')
        expect(svg).not.toBeNull()
        expect(svg).toHaveClass('size-4', 'animate-spin')
        expect(svg).toHaveAttribute('aria-hidden', 'true')
        expect(svg).toHaveAttribute('viewBox', '0 0 24 24')
        expect(svg).toHaveAttribute('stroke-width', '1.5')
    })
})
