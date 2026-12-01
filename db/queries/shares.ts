/**
 * Shares Drizzle query module.
 *
 * Replaces utils/firestore/shares.ts. Operates on the `shares` table defined
 * in db/schema.ts. All old Firestore primitives are mapped:
 *   - FieldValue.increment()      → sql`${col} + 1`
 *   - collection().where()        → db.select().where()
 *   - doc().set() / doc().update() → db.insert() / db.update()
 *   - doc().delete()              → db.delete()
 *
 * The key architectural difference from the old Firestore version: the shared
 * content snapshot (collection items + advancedFilters + collection metadata)
 * is captured at share-creation time and stored in `shares.snapshot`. The
 * public read path therefore never needs to touch the user's own preferences
 * row, which eliminates the cross-domain read that the old code required.
 *
 * Ownership is always derived from the Auth.js session by the API route layer
 * (via withAuth); the functions here trust the userId passed by the route.
 */

import { and, desc, eq, sql } from 'drizzle-orm'

import { db } from '@/db'
import { profiles, shares, users } from '@/db/schema'
import { requestOrigin } from '@/lib/requestOrigin'
import type { UserList } from '@/types/collections'
import type {
    CreateShareRequest,
    CreateShareResponse,
    ShareableLink,
    ShareSettings,
    ShareStats,
    SharedCollectionData,
    ShareValidationResult,
} from '@/types/sharing'
import {
    DEFAULT_SHARE_SETTINGS,
    isValidShareId,
    SHARE_CONSTRAINTS,
    SHARE_EXPIRATION_DURATIONS,
} from '@/types/sharing'
import type { Content } from '@/typings'
import { toSharedTitles } from '@/utils/sharedTitles'

/* -------------------------------------------------------------------------- */
/*  Internal helpers                                                           */
/* -------------------------------------------------------------------------- */

const { MAX_SHARES_PER_USER, MAX_ACTIVE_SHARES, MAX_SHARED_TITLES } = SHARE_CONSTRAINTS

/**
 * A request the share layer refuses, with the HTTP status the route answers:
 * 400 for a collection with nothing to share, 404 for a missing share, 403
 * for someone else's share, 409 for a limit.
 */
export class ShareRequestError extends Error {
    constructor(
        message: string,
        readonly status: 400 | 403 | 404 | 409
    ) {
        super(message)
        this.name = 'ShareRequestError'
    }
}

/** The share row, or a ShareRequestError when it is missing or not the caller's. */
async function ownedShare(shareId: string, userId: string, verb: string) {
    const rows = isValidShareId(shareId)
        ? await db
              .select({
                  id: shares.id,
                  userId: shares.userId,
                  isActive: shares.isActive,
                  collectionId: shares.collectionId,
              })
              .from(shares)
              .where(eq(shares.id, shareId))
              .limit(1)
        : []
    if (rows.length === 0) throw new ShareRequestError('Share link not found', 404)
    if (rows[0].userId !== userId) {
        throw new ShareRequestError(`Only the owner can ${verb} this share link`, 403)
    }
    return rows[0]
}

/**
 * A name the owner actually has, or undefined: blank names and the "User"
 * placeholder a new profile gets (createProfileForAccount) are not names, so
 * a share shows no "Shared by" rather than a made-up one.
 */
function realName(value: string | null | undefined): string | undefined {
    const name = value?.trim()
    if (!name || name === 'User') return undefined
    return name
}

/** How many of the user's links are switched on. */
async function activeShareCount(userId: string): Promise<number> {
    const rows = await db
        .select({ count: sql<number>`count(*)` })
        .from(shares)
        .where(and(eq(shares.userId, userId), eq(shares.isActive, true)))
    return Number(rows[0]?.count ?? 0)
}

function activeLimitError(): ShareRequestError {
    return new ShareRequestError(
        `You can have at most ${MAX_ACTIVE_SHARES} active share links. Turn one off or delete it first.`,
        409
    )
}

/**
 * Map a raw `shares` table row to a `ShareableLink` DTO.
 *
 * The `expiresAt` column is nullable in SQLite (stored as integer | null).
 * ShareableLink.expiresAt is `number | null`, so the cast is safe.
 */
function rowToShareableLink(row: typeof shares.$inferSelect): ShareableLink {
    return {
        id: row.id,
        collectionId: row.collectionId,
        userId: row.userId,
        collectionName: row.collectionName ?? '',
        itemCount: row.itemCount,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt ?? null,
        isActive: row.isActive,
        viewCount: row.viewCount,
        lastViewedAt: row.lastViewedAt ?? undefined,
        allowDuplicates: row.allowDuplicates,
        settings: (row.settings ?? DEFAULT_SHARE_SETTINGS) as ShareSettings,
    }
}

/** Whether the link has passed its expiry timestamp. */
function isShareExpired(share: ShareableLink): boolean {
    return share.expiresAt !== null && Date.now() > share.expiresAt
}

/* -------------------------------------------------------------------------- */
/*  Public query functions                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Create a new share link.
 *
 * The caller MUST pass the collection object (so we can build the snapshot
 * at write time). The route layer fetches the collection from userPreferences
 * before calling here - this function is pure persistence.
 *
 * @param userId       Authenticated user id (from session - never trusted from client).
 * @param collectionId The collection being shared.
 * @param collection   The live UserList object (used to build snapshot + metadata).
 * @param request      CreateShareRequest body from the API caller.
 */
export async function createShare(
    userId: string,
    collectionId: string,
    collection: UserList,
    request: CreateShareRequest
): Promise<CreateShareResponse> {
    // --- What the link will show: the collection's saved titles, card fields only ---
    const titles = toSharedTitles(collection.items)
    if (titles.length === 0) {
        throw new ShareRequestError(
            'This collection has no saved titles to share yet. Add a title first.',
            400
        )
    }

    // --- Enforce per-user share limits ---
    const userShareRows = await db
        .select({ id: shares.id, isActive: shares.isActive })
        .from(shares)
        .where(eq(shares.userId, userId))

    if (userShareRows.length >= MAX_SHARES_PER_USER) {
        throw new ShareRequestError(
            `You can have at most ${MAX_SHARES_PER_USER} share links. Delete an old one first.`,
            409
        )
    }

    if (userShareRows.filter((r) => r.isActive).length >= MAX_ACTIVE_SHARES) {
        throw activeLimitError()
    }

    // --- Compute expiry (an unknown option means never) ---
    const expirationMs = SHARE_EXPIRATION_DURATIONS[request.expiresIn ?? 'never'] ?? null
    const expiresAt = expirationMs ? Date.now() + expirationMs : null

    // --- Settings: the owner chooses only whether their name shows ---
    const settings: ShareSettings = {
        ...DEFAULT_SHARE_SETTINGS,
        showOwnerName: request.settings?.showOwnerName !== false,
    }

    // --- The snapshot stored for public read (older rows also hold the whole collection) ---
    const snapshot: NonNullable<(typeof shares.$inferSelect)['snapshot']> = {
        // A SharedTitle is a Content with only the card fields
        items: titles as unknown as Content[],
    }

    // --- Persist ---
    const ts = Date.now()
    const inserted = await db
        .insert(shares)
        .values({
            collectionId,
            userId,
            collectionName: collection.name,
            itemCount: titles.length,
            createdAt: ts,
            expiresAt,
            isActive: true,
            viewCount: 0,
            allowDuplicates: request.allowDuplicates !== false,
            settings,
            snapshot,
        })
        .returning()

    const row = inserted[0]
    const share = rowToShareableLink(row)

    // The address the owner is using right now (lib/requestOrigin.ts).
    const baseUrl = await requestOrigin()
    return {
        shareId: share.id,
        shareUrl: `${baseUrl}/shared/${share.id}`,
        share,
    }
}

/**
 * Validate and return a share by ID (public - no auth required).
 *
 * Enforces isActive and expiry server-side.
 */
export async function getShareById(shareId: string): Promise<ShareValidationResult> {
    if (!isValidShareId(shareId)) {
        return { valid: false, error: 'Invalid share link format' }
    }

    const rows = await db.select().from(shares).where(eq(shares.id, shareId)).limit(1)

    if (rows.length === 0) {
        return { valid: false, error: 'Share link not found or has been deleted' }
    }

    const share = rowToShareableLink(rows[0])

    if (!share.isActive) {
        return { valid: false, error: 'This share link has been deactivated by the owner' }
    }

    if (isShareExpired(share)) {
        return { valid: false, error: 'This share link has expired' }
    }

    return { valid: true, share }
}

/**
 * Fetch the full shared-collection payload for the public view page.
 *
 * Returns null when the share is invalid, inactive, or expired.
 * The `snapshot` column holds the collection content captured at creation time,
 * so this requires no cross-domain read into userPreferences.
 *
 * `ownerName` is resolved from the `profiles` table (displayName, then username,
 * then users.name; never the email address) when `settings.showOwnerName` is
 * true. With no real name it is left out, never made up.
 */
export async function getSharedCollectionData(
    shareId: string
): Promise<SharedCollectionData | null> {
    // Single query: fetch the full row so we can validate AND read the snapshot
    // in one round-trip (avoids the double-select from calling getShareById + raw).
    if (!isValidShareId(shareId)) return null

    const rows = await db.select().from(shares).where(eq(shares.id, shareId)).limit(1)

    if (rows.length === 0) return null

    const row = rows[0]
    const share = rowToShareableLink(row)

    if (!share.isActive || isShareExpired(share)) return null

    // The snapshot's titles, card fields only (older rows hold whole title objects).
    const allTitles = toSharedTitles(row.snapshot?.items)

    // Resolve owner name when the share settings allow it.
    let ownerName: string | undefined
    if (share.settings.showOwnerName) {
        // Try profiles table first (has displayName / username).
        const profileRows = await db
            .select({
                displayName: profiles.displayName,
                username: profiles.username,
            })
            .from(profiles)
            .where(eq(profiles.userId, share.userId))
            .limit(1)

        if (profileRows.length > 0) {
            const p = profileRows[0]
            ownerName = realName(p.displayName) ?? realName(p.username)
        }

        // Fall back to the Auth.js `user` table's name (never the email).
        if (!ownerName) {
            const userRows = await db
                .select({ name: users.name })
                .from(users)
                .where(eq(users.id, share.userId))
                .limit(1)
            ownerName = realName(userRows[0]?.name)
        }
    }

    return {
        share: {
            id: share.id,
            collectionName: share.collectionName,
            itemCount: allTitles.length,
            createdAt: share.createdAt,
            expiresAt: share.expiresAt,
        },
        titles: allTitles.slice(0, MAX_SHARED_TITLES),
        ownerName,
        canDuplicate: share.allowDuplicates,
    }
}

/**
 * Increment viewCount and stamp lastViewedAt for a share.
 *
 * Fire-and-forget from the client (POST to the shareId route).
 * Does NOT validate isActive/expiry - that check happens in the POST handler
 * before this is called.
 */
export async function incrementViewCount(shareId: string): Promise<void> {
    try {
        await db
            .update(shares)
            .set({
                viewCount: sql`${shares.viewCount} + 1`,
                lastViewedAt: Date.now(),
            })
            .where(eq(shares.id, shareId))
    } catch (error) {
        // Non-fatal: view tracking should never break the page.
        console.error('Error incrementing share view count:', error)
    }
}

/**
 * Toggle the isActive flag for a share (activate / deactivate).
 *
 * Only the owner (matched by userId) may call this.
 */
export async function toggleShare(
    shareId: string,
    userId: string,
    isActive: boolean
): Promise<void> {
    const row = await ownedShare(shareId, userId, 'change')

    // Switching a link back on counts against the same limit as making one.
    if (isActive && !row.isActive && (await activeShareCount(userId)) >= MAX_ACTIVE_SHARES) {
        throw activeLimitError()
    }

    await db
        .update(shares)
        .set({ isActive })
        .where(and(eq(shares.id, shareId), eq(shares.userId, userId)))
}

/**
 * Replace a link's titles and name with the collection's saved ones now, so
 * the same address shows the owner's later changes.
 *
 * Only the owner (matched by userId) may call this. `findCollection` looks up
 * the collection the link was made from in the owner's own data.
 */
export async function refreshShareSnapshot(
    shareId: string,
    userId: string,
    findCollection: (collectionId: string) => Promise<UserList | undefined>
): Promise<ShareableLink> {
    const row = await ownedShare(shareId, userId, 'update')
    const collection = await findCollection(row.collectionId)
    if (!collection) {
        throw new ShareRequestError('The collection this link was made from is gone.', 404)
    }
    const titles = toSharedTitles(collection.items)
    if (titles.length === 0) {
        throw new ShareRequestError(
            'This collection has no saved titles now. Add a title, or delete the link.',
            400
        )
    }
    const updated = await db
        .update(shares)
        .set({
            collectionName: collection.name,
            itemCount: titles.length,
            snapshot: { items: titles as unknown as Content[] },
        })
        .where(
            and(
                eq(shares.id, shareId),
                eq(shares.userId, userId),
                eq(shares.collectionId, collection.id)
            )
        )
        .returning()
    if (updated.length === 0) throw new ShareRequestError('Share link not found', 404)
    return rowToShareableLink(updated[0])
}

/**
 * Permanently delete a share record.
 *
 * Only the owner (matched by userId) may call this.
 */
export async function deleteShare(shareId: string, userId: string): Promise<void> {
    await ownedShare(shareId, userId, 'delete')
    await db.delete(shares).where(and(eq(shares.id, shareId), eq(shares.userId, userId)))
}

/**
 * Fetch all shares for a user, sorted newest-first.
 */
export async function getUserShares(userId: string): Promise<ShareableLink[]> {
    const rows = await db
        .select()
        .from(shares)
        .where(eq(shares.userId, userId))
        .orderBy(desc(shares.createdAt))

    return rows.map(rowToShareableLink)
}

/**
 * Compute share statistics for a user (total, active, views, most-viewed).
 */
export async function getShareStats(userId: string): Promise<ShareStats> {
    const userShares = await getUserShares(userId)

    const activeShares = userShares.filter((s) => s.isActive).length
    const totalViews = userShares.reduce((sum, s) => sum + s.viewCount, 0)

    let mostViewedShare: ShareStats['mostViewedShare']
    if (userShares.length > 0) {
        const top = userShares.reduce((max, s) => (s.viewCount > max.viewCount ? s : max))
        if (top.viewCount > 0) {
            mostViewedShare = {
                shareId: top.id,
                collectionName: top.collectionName,
                viewCount: top.viewCount,
            }
        }
    }

    return {
        totalShares: userShares.length,
        activeShares,
        totalViews,
        mostViewedShare,
    }
}
