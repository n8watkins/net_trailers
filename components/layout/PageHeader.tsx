import type { ReactNode } from 'react'

interface PageHeaderProps {
    /** Page title, shown at 32px */
    title: ReactNode
    /** Optional 28px icon before the title */
    icon?: ReactNode
    /** Tailwind text color for the icon */
    iconColor?: string
    /** Buttons on the right of the title (e.g. Manage); wrap below it on phones */
    actions?: ReactNode
    /** Toolbar under the title: filters, search. Pass nothing while the list is empty. */
    children?: ReactNode
    /**
     * Lines the title may take before it is cut with an ellipsis (default 1).
     * 2 suits a title the visitor did not choose and must read whole, such as
     * a shared collection's name on a phone; the lines are balanced.
     */
    titleLines?: 1 | 2
}

/**
 * The one header used by every account page (Ratings, History, Collections,
 * Rankings, Notifications, Settings): a 32px title, no subtitle, the page's
 * actions on the right and its toolbar underneath.
 */
export default function PageHeader({
    title,
    icon,
    iconColor = 'text-brand-400',
    actions,
    children,
    titleLines = 1,
}: PageHeaderProps) {
    const twoLines = titleLines === 2
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <div className={`flex min-w-0 gap-3 ${twoLines ? 'items-start' : 'items-center'}`}>
                    {icon && (
                        <span
                            // A two-line title starts at the top: centre the icon on its first line
                            className={`flex h-7 w-7 shrink-0 items-center justify-center [&>svg]:h-7 [&>svg]:w-7 ${twoLines ? 'mt-1.5' : ''} ${iconColor}`}
                            aria-hidden="true"
                        >
                            {icon}
                        </span>
                    )}
                    <h1
                        className={`${twoLines ? 'line-clamp-2 text-balance break-words' : 'truncate'} min-w-0 text-[2rem] font-bold leading-10 text-white`}
                    >
                        {title}
                    </h1>
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
            {children}
        </div>
    )
}
