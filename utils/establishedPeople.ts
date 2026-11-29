/**
 * Which people may appear in a public "trending people" list.
 *
 * TMDB's trending-people feed mixes household names with performers from
 * softcore and adult titles, and it does not flag most of them: both the
 * person and their titles come back with `adult: false`. What does tell the
 * two apart is audience size. A mainstream actor or director is known for at
 * least one title that thousands of people have rated; these performers are
 * known only for titles with a few dozen votes.
 *
 * So a person is listed only when TMDB does not flag them as adult and at
 * least one of their known-for titles has a real audience. The rule looks at
 * numbers, never at words in a title, so it works in every language.
 */

/** Votes a known-for title needs before it counts as widely seen. */
export const ESTABLISHED_TITLE_MIN_VOTES = 500

interface KnownForTitle {
    adult?: boolean
    vote_count?: number
}

interface ListedPerson {
    adult?: boolean
    known_for?: KnownForTitle[]
}

/** True when the person is known for at least one widely seen, non-adult title. */
export function isEstablishedPerson(person: ListedPerson | null | undefined): boolean {
    if (!person || person.adult === true) return false
    if (!Array.isArray(person.known_for)) return false
    return person.known_for.some(
        (title) =>
            !!title &&
            title.adult !== true &&
            typeof title.vote_count === 'number' &&
            title.vote_count >= ESTABLISHED_TITLE_MIN_VOTES
    )
}

/** Keeps the established people of a list, in their original order. */
export function filterEstablishedPeople<T extends ListedPerson>(people: readonly T[]): T[] {
    return (people ?? []).filter(isEstablishedPerson)
}
