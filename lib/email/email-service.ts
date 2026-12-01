import type { LimitRule } from '@/lib/durableLimit'
import { sendEmail } from './gate'
import { announcementEmail, customEmail } from './templates'

/**
 * The admin composer's branded emails (announcement and custom). Every send
 * goes through the email gate (lib/email/gate.ts), which enforces the
 * site-wide caps plus any per-caller `limits` passed here, and throws
 * EmailLimitError when one is used up. Each method returns null when no email
 * provider is configured. The sign-in link is sent by the Auth.js provider
 * (lib/authConfig.ts), not from here.
 */
export class EmailService {
    /** Send an announcement email. */
    static async sendAnnouncement(
        params: {
            to: string
            userName: string
            subject: string
            message: string
            unsubscribeToken?: string
        },
        limits: LimitRule[] = []
    ) {
        const { to, ...rest } = params
        return sendEmail('announcement', { to, ...(await announcementEmail(rest)) }, limits)
    }

    /** Send a custom email with sanitised rich HTML content. */
    static async sendCustomEmail(
        params: {
            to: string
            userName: string
            subject: string
            htmlContent: string
            unsubscribeToken?: string
        },
        limits: LimitRule[] = []
    ) {
        const { to, ...rest } = params
        return sendEmail('custom', { to, ...(await customEmail(rest)) }, limits)
    }
}
