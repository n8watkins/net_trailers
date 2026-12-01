/**
 * Email Preview Renderer
 *
 * Renders the same templates the real sends use, to HTML for the admin preview.
 */

import { announcementEmail, customEmail } from './templates'

const PREVIEW_TOKEN = 'preview-token'

export async function renderAnnouncementPreview(params: {
    userName: string
    subject: string
    message: string
}): Promise<string> {
    return (await announcementEmail({ ...params, unsubscribeToken: PREVIEW_TOKEN })).html
}

export async function renderCustomPreview(params: {
    userName: string
    subject: string
    htmlContent: string
}): Promise<string> {
    return (await customEmail({ ...params, unsubscribeToken: PREVIEW_TOKEN })).html
}
