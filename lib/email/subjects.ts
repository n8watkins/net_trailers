/** Header-safe text helpers for email subject lines. */

/** Header-safe: one line, trimmed, cut at a word with "..." when long. */
export function oneLine(value: string, max: number): string {
    const text = value.replace(/\s+/g, ' ').trim()
    if (text.length <= max) return text
    const cut = text.lastIndexOf(' ', max)
    return `${text.slice(0, cut > 0 ? cut : max).replace(/[\s,.;:-]+$/, '')}...`
}

/** "A", "A and B", "A, B and C", "A, B and 2 others". */
export function nameList(list: string[]): string {
    const names = [...new Set(list.filter(Boolean))]
    if (names.length === 0) return 'Someone'
    if (names.length === 1) return names[0]
    if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    const rest = names.length - 2
    return `${names[0]}, ${names[1]} and ${rest} ${rest === 1 ? 'other' : 'others'}`
}
