import type { Locator, Page } from '@playwright/test'

/**
 * The title window (components/modals/Modal.tsx): the dialog that holds its own
 * "Close modal" button. Its accessible name is the title, so it is found by
 * that button instead.
 */
export function titleWindow(page: Page): Locator {
    return page
        .getByRole('dialog')
        .filter({ has: page.getByRole('button', { name: 'Close modal', exact: true }) })
}
