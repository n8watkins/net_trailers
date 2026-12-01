/**
 * The weekly trending digest (cron: Mondays 02:00 UTC). Creates in-app
 * notifications for the week's top trending titles for everyone with trending
 * updates (and in-app notifications) turned on. It sends no email. `adminOnly`
 * limits it to the admin's own account.
 */

import { db } from '@/db'
import { createNotification } from '@/db/queries/notifications'
import { getAdminUserId } from '@/db/queries/_helpers'
import { userPreferences, users } from '@/db/schema'
import type { Content } from '@/typings'

export async function runTrendingDigest({ adminOnly }: { adminOnly: boolean }) {
    const TMDB_API_KEY = process.env.TMDB_API_KEY
    if (!TMDB_API_KEY) throw new Error('TMDB API key not configured')

    console.log('📊 [Trending] Starting weekly trending digest')

    // Fetch current trending from TMDB
    const [moviesRes, tvRes] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/trending/movie/week?api_key=${TMDB_API_KEY}`),
        fetch(`https://api.themoviedb.org/3/trending/tv/week?api_key=${TMDB_API_KEY}`),
    ])

    if (!moviesRes.ok || !tvRes.ok) {
        throw new Error('Failed to fetch TMDB data')
    }

    const moviesData = await moviesRes.json()
    const tvData = await tvRes.json()

    console.log(
        `📊 [Trending] Fetched ${moviesData.results.length} movies, ${tvData.results.length} TV shows`
    )

    // Resolve the admin's Turso id from ADMIN_EMAILS (the old ADMIN_UID
    // env var was removed in the Firebase→Turso migration).
    const adminUserId = adminOnly ? await getAdminUserId() : null

    if (adminOnly) {
        console.log(`📊 [Trending] Running in ADMIN-ONLY mode`)
    } else {
        console.log(`📊 [Trending] Running in ALL USERS mode`)
    }

    // Users come from the `users` table; notification prefs from the
    // `userPreferences.data` JSON blob.
    const allUsers = await db.select().from(users)
    const allPrefs = await db.select().from(userPreferences)

    // Build a fast lookup map: userId -> preferences data
    const prefsMap = new Map(allPrefs.map((row) => [row.userId, row.data]))

    console.log('🔔 [Trending] Creating in-app notifications...')
    let notificationsCreated = 0
    let notificationsSkipped = 0

    // Prepare top trending items (top 3 movies + top 3 TV shows)
    const topMovies = moviesData.results.slice(0, 3)
    const topShows = tvData.results.slice(0, 3)
    const allTrendingItems = [
        ...topMovies.map((m: Content) => ({ ...m, media_type: 'movie' })),
        ...topShows.map((s: Content) => ({ ...s, media_type: 'tv' })),
    ]

    console.log(`🔔 [Trending] Will notify about ${allTrendingItems.length} trending items`)

    for (const user of allUsers) {
        const userId = user.id

        // ADMIN ONLY MODE: Skip all users except admin
        if (adminOnly && (!adminUserId || userId !== adminUserId)) {
            continue
        }

        const prefs = prefsMap.get(userId)

        // Trending is opt-in, and the master in-app switch can turn it off too.
        const trendingEnabled = prefs?.notifications?.types?.trending_update ?? false
        const inAppEnabled = prefs?.notifications?.inApp ?? true

        if (!trendingEnabled || !inAppEnabled) {
            notificationsSkipped++
            continue
        }

        try {
            // Create individual notification for each trending item using the
            // Drizzle-backed createNotification (direct DB write, not an HTTP call)
            for (const item of allTrendingItems) {
                const title = item.title || item.name
                const mediaType = item.media_type === 'movie' ? 'movie' : 'tv'

                await createNotification(userId, {
                    type: 'trending_update',
                    title: 'Now Trending! 🔥',
                    message: `${title} is currently trending this week!`,
                    contentId: item.id,
                    mediaType: mediaType,
                    imageUrl: item.poster_path
                        ? `https://image.tmdb.org/t/p/w500${item.poster_path}`
                        : undefined,
                    actionUrl: `/${mediaType}/${item.id}`,
                    expiresIn: 7, // Expire after 7 days
                })

                notificationsCreated++

                // Small delay between notifications to avoid rate limiting
                await new Promise((resolve) => setTimeout(resolve, 50))
            }

            console.log(
                `🔔 [Trending] Created ${allTrendingItems.length} notifications for user ${userId}`
            )
        } catch (notifError) {
            console.error(
                `🔔 ❌ [Trending] Failed to create notifications for ${userId}:`,
                notifError
            )
        }
    }

    console.log(`🔔 [Trending] Created ${notificationsCreated} total in-app notifications`)
    console.log(`🔔 [Trending] Skipped ${notificationsSkipped} users (trending or in-app off)`)

    return {
        notificationsCreated,
        totalUsers: allUsers.length,
        skippedUsers: notificationsSkipped,
    }
}
