/**
 * The sign-in link email: the one email the site sends, and only when someone
 * asks for it. Plain HTML built as a string, with no rendering library.
 *
 * Layout: header (mark and live text wordmark), card, footer. Dark by default;
 * clients that report `prefers-color-scheme: light` get a light variant through
 * the classes below. Backgrounds are set on table cells (bgcolor and style),
 * not only on <body>, so clients that re-colour emails (Gmail's dark mode) keep
 * the layout legible.
 */

import {
    BRAND_FONT,
    COLORS,
    N8BUILDS_URL,
    PORTFOLIO_PROJECT_URL,
    SANS,
    logoUrl,
    n8buildsMarkUrl,
    siteUrl,
} from './brand'

const D = COLORS.dark
const L = COLORS.light
const ACCENT = COLORS.accent

export const SIGN_IN_SUBJECT = 'Your NetTrailers sign-in link'

const TITLE = 'Sign in to NetTrailers'
const PREHEADER = 'The link works once and expires in 24 hours.'
const REASON =
    "You got this because someone asked to sign in to NetTrailers with this address. If it wasn't you, ignore it: nobody can sign in without the link."

/** Text placed into HTML, or into a double-quoted attribute. */
export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;')
}

/**
 * Invisible padding after the inbox preview line, so a mail client does not
 * fill the rest of the preview with the start of the body.
 */
const PREVIEW_PADDING = ' ‌​‍‎‏﻿'.repeat(105)

const CSS = `
:root{color-scheme:dark light;supported-color-schemes:dark light}
body{margin:0;padding:0;-webkit-text-size-adjust:100%;text-size-adjust:100%}
a{text-decoration:none}
img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}
@media (prefers-color-scheme:light){
.nt-bg{background:${L.page}!important}
.nt-card{background:${L.card}!important;border-color:${L.border}!important;border-top-color:${ACCENT}!important}
.nt-ink{color:${L.ink}!important}
.nt-body{color:${L.body}!important}
.nt-subtle{color:${L.subtle}!important}
.nt-link{color:${L.link}!important}
.nt-net{color:${L.net}!important}
.nt-trailers{color:${L.trailers}!important}
}
@media only screen and (max-width:480px){
.nt-pad{padding-left:20px!important;padding-right:20px!important}
.nt-card-pad{padding:28px 20px!important}
.nt-h1{font-size:22px!important;line-height:28px!important}
.nt-btn-table{width:100%!important}
.nt-btn{display:block!important;text-align:center!important}
}`

/** Fonts sit in style attributes, which are double-quoted. */
const sans = escapeHtml(SANS)
const brandFont = escapeHtml(BRAND_FONT)

const TABLE = 'role="presentation" cellPadding="0" cellSpacing="0" border="0"'
const SMALL = `font:400 13px/20px ${sans};color:${D.subtle}`
const FOOT_LINK = `color:${D.subtle};text-decoration-line:none;text-decoration:underline;white-space:nowrap`

function html(url: string): string {
    const site = siteUrl()
    const href = escapeHtml(url)
    const siteHref = escapeHtml(site)
    return (
        `<!DOCTYPE html><html dir="ltr" lang="en"><head>` +
        `<meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/>` +
        `<meta name="color-scheme" content="dark light"/>` +
        `<meta name="supported-color-schemes" content="dark light"/>` +
        `<meta name="x-apple-disable-message-reformatting"/>` +
        `<title>${TITLE}</title>` +
        `<link href="https://fonts.googleapis.com/css2?family=Lexend:wght@700&amp;display=swap" rel="stylesheet"/>` +
        `<style>${CSS}</style></head>` +
        `<body class="nt-bg" style="background:${D.page};margin:0;padding:0">` +
        `<div style="display:none;overflow:hidden;line-height:1px;opacity:0;max-height:0;max-width:0">${PREHEADER}<div>${PREVIEW_PADDING}</div></div>` +
        `<table ${TABLE} class="nt-bg" width="100%" bgcolor="${D.page}" style="background:${D.page}"><tbody><tr>` +
        `<td align="center" class="nt-bg" bgcolor="${D.page}" style="padding:28px 12px 32px;background:${D.page}">` +
        `<table ${TABLE} width="100%" style="max-width:600px"><tbody>` +
        // Header: the mark and the wordmark as live text
        `<tr><td class="nt-pad" style="padding:0 8px 18px">` +
        `<a href="${siteHref}" style="color:#067df7;text-decoration-line:none;text-decoration:none" target="_blank">` +
        `<table ${TABLE}><tbody><tr>` +
        `<td style="padding-right:10px;vertical-align:middle">` +
        `<img alt="" height="32" src="${escapeHtml(logoUrl())}" style="display:block;outline:none;border:none;text-decoration:none;width:32px;height:32px;border-radius:7px" width="32"/></td>` +
        `<td style="vertical-align:middle;font:700 22px/28px ${brandFont};letter-spacing:-.3px">` +
        `<span class="nt-net" style="color:${D.net}">Net</span><span class="nt-trailers" style="color:${D.trailers}">Trailers</span></td>` +
        `</tr></tbody></table></a></td></tr>` +
        // Card
        `<tr><td class="nt-card nt-card-pad" bgcolor="${D.card}" style="background:${D.card};border:1px solid ${D.border};border-top:3px solid ${ACCENT};border-radius:12px;padding:32px 36px">` +
        `<h1 class="nt-h1 nt-ink" style="margin:0 0 12px;font:700 24px/30px ${sans};color:${D.ink}">${TITLE}</h1>` +
        `<p class="nt-body" style="margin:0 0 16px;font:400 16px/24px ${sans};color:${D.body}">Use the button below to sign in. The link works once and expires in 24 hours.</p>` +
        // A red button with white text; the colour sits on the cell and the link
        `<table ${TABLE} class="nt-btn-table" style="margin:8px 0 4px"><tbody><tr>` +
        `<td bgcolor="${ACCENT}" style="border-radius:8px;background:${ACCENT}">` +
        `<a class="nt-btn" href="${href}" style="color:${COLORS.onAccent};text-decoration-line:none;display:inline-block;padding:13px 26px;font:700 15px/20px ${sans};text-decoration:none;border-radius:8px;background:${ACCENT}" target="_blank">Sign in</a>` +
        `</td></tr></tbody></table>` +
        `<div style="height:16px"></div>` +
        `<p class="nt-subtle" style="margin:0 0 10px;${SMALL}">Open it in the browser where you want to be signed in (Safari or Chrome), not in your email app&#x27;s preview.</p>` +
        `<p class="nt-subtle" style="margin:0;${SMALL}">Button not working? Copy this link into your browser:<br/>` +
        `<a class="nt-link" href="${href}" style="color:${D.link};text-decoration-line:none;text-decoration:none;font-weight:400;word-break:break-all" target="_blank">${href}</a></p>` +
        `</td></tr>` +
        // Footer
        `<tr><td class="nt-pad" style="padding:22px 8px 0">` +
        `<p class="nt-subtle" style="margin:0 0 10px;${SMALL}">${escapeHtml(REASON)}</p>` +
        `<p class="nt-subtle" style="margin:0 0 10px;${SMALL}">` +
        `<a class="nt-subtle" href="${siteHref}" style="${FOOT_LINK}" target="_blank">${escapeHtml(site.replace(/^https?:\/\//, ''))}</a></p>` +
        `<p class="nt-subtle" style="margin:0;${SMALL};font-size:12px;line-height:18px">NetTrailers is a ` +
        `<a class="nt-subtle" href="${PORTFOLIO_PROJECT_URL}" style="${FOOT_LINK}" target="_blank">portfolio project</a> by ` +
        `<a class="nt-subtle" href="${N8BUILDS_URL}" style="${FOOT_LINK}" target="_blank">` +
        `<img alt="" height="14" src="${escapeHtml(n8buildsMarkUrl())}" style="display:inline-block;outline:none;border:none;text-decoration:none;width:14px;height:14px;border-radius:3px;vertical-align:middle;margin:0 4px 2px 0" width="14"/>n8builds.dev</a></p>` +
        `</td></tr>` +
        `</tbody></table></td></tr></tbody></table></body></html>`
    )
}

function text(url: string): string {
    return (
        [
            TITLE,
            '',
            'Use this link to sign in. It works once and expires in 24 hours:',
            url,
            '',
            'Open it in the browser where you want to be signed in.',
            '',
            '--',
            REASON,
            `NetTrailers: ${siteUrl()}`,
            `NetTrailers is a portfolio project by n8builds.dev: ${PORTFOLIO_PROJECT_URL}`,
        ].join('\n') + '\n'
    )
}

export function signInEmail(url: string): { subject: string; html: string; text: string } {
    return { subject: SIGN_IN_SUBJECT, html: html(url), text: text(url) }
}
