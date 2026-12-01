import { ShieldCheckIcon } from '@heroicons/react/24/solid'
import { useChildSafety } from '../../hooks/useChildSafety'
import { useAuthStatus } from '../../hooks/useAuthStatus'
import { useModalStore } from '../../stores/modalStore'

/**
 * Visual indicator that displays when Child Safety Mode is active
 * Shows as a subtle badge in the navbar
 *
 * ADVANCED FEATURE: Requires authentication
 * - For authenticated users: Indicates Child Safety Mode is active
 * - For guests: Clicking shows auth modal to sign up for this feature
 *
 * The PIN that locks the mode is in app/api/child-safety/pin and lib/childSafetyLock.ts.
 */
export function ChildSafetyIndicator() {
    const { isEnabled, isLoading } = useChildSafety()
    const { isGuest } = useAuthStatus()
    const { openAuthModal } = useModalStore()

    // Don't render if loading or disabled
    if (isLoading || !isEnabled) {
        return null
    }

    const handleClick = () => {
        // If user is a guest, show auth modal to sign up
        if (isGuest) {
            openAuthModal('signup')
        }
        // If authenticated, do nothing (just visual indicator)
        // In the future, this could open settings or PIN protection
    }

    return (
        <button
            type="button"
            onClick={handleClick}
            aria-label="Child Safe"
            className="flex items-center gap-2 px-2 xl:px-4 py-2 bg-[#141414] border border-[#454545] rounded-md hover:border-[#666666] transition-colors cursor-pointer"
            title={
                isGuest
                    ? 'Child Safety Mode - Sign up to enable this feature'
                    : 'Child Safety Mode is active'
            }
        >
            <ShieldCheckIcon className="w-5 h-5 text-brand-400 flex-shrink-0" />
            {/* Icon only below xl, so the header fits from 1024 px up */}
            <span className="hidden xl:inline text-sm font-medium text-[#e5e5e5] whitespace-nowrap">
                Child Safe
            </span>
        </button>
    )
}
