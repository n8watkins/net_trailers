/** TMDB ids are plain digits; anything else must never reach a TMDB URL. */
export function isNumericId(value: unknown): value is string {
    return typeof value === 'string' && /^\d{1,12}$/.test(value)
}
