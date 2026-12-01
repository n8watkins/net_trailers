import type { SVGProps } from 'react'

/**
 * Icons that Heroicons does not have, drawn in its outline style
 * (24 px grid, 1.5 stroke, round caps and joins, `currentColor`).
 * Size and colour come from `className`, like the Heroicons components.
 */

function OutlineIcon({ children, ...props }: SVGProps<SVGSVGElement>) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {children}
        </svg>
    )
}

/** A cookie: a round biscuit with a bite out of the top right and three chips. */
export function CookieIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <OutlineIcon {...props}>
            <path d="M20.9 13A9 9 0 1 1 11 3.1a3.5 3.5 0 0 0 4.2 4.2 3 3 0 0 0 5.7 5.7Z" />
            <path d="M8.5 9.5h.01M9 15h.01M14.5 14.5h.01M15 18h.01" />
        </OutlineIcon>
    )
}

/** A spinner: a three-quarter arc. Use with `animate-spin`. */
export function SpinnerIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <OutlineIcon {...props}>
            <path d="M12 3a9 9 0 1 0 9 9" />
        </OutlineIcon>
    )
}

/** A dashed circle, for "nothing recorded yet". */
export function DashedCircleIcon(props: SVGProps<SVGSVGElement>) {
    return (
        <OutlineIcon {...props}>
            <circle cx="12" cy="12" r="9" strokeDasharray="3.5 3.5" />
        </OutlineIcon>
    )
}
