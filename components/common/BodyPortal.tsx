'use client'

import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { useCanPortal } from '@/hooks/useCanPortal'

/**
 * Renders a window (a `fixed inset-0` dialog) straight into `document.body`.
 *
 * A fixed element is placed against the viewport only while no ancestor has a
 * transform, filter, backdrop-filter, contain or will-change: any of those makes
 * that ancestor its containing block. The settings panel has `backdrop-blur-lg`
 * (app/settings/_components/SettingsFrame.tsx), so a dialog rendered inside a
 * settings section was centred in the panel, not the screen, and could be
 * clipped by the panel's overflow. Rendering into the body avoids every such
 * ancestor.
 *
 * During server rendering and hydration nothing is rendered (there is no
 * document); a window opened after the page has hydrated renders in the same
 * commit, so its focus trap finds it straight away.
 */
export default function BodyPortal({ children }: { children: ReactNode }) {
    return useCanPortal() ? createPortal(children, document.body) : null
}
