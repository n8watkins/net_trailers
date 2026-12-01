/**
 * Deleting the uploaded image files of posts (threads and replies) that were
 * deleted or edited. The one place every path goes through: the owner's delete
 * routes, a thread owner deleting a reply, the admin report removal and a
 * thread edit that drops an image.
 *
 * The database change is the source of truth and has already happened when
 * this runs, so nothing here throws: a missing bucket or a failed delete is
 * logged and the files stay behind (the account delete sweeps them later).
 */

import { unreferencedUploadKeys, type PostImage } from '@/db/queries/threads'
import { cloudflareEnv } from '@/lib/cloudflare/env'
import { deleteUploadKeys } from '@/lib/uploads'

/**
 * Delete the files behind `images` (each paired with its post's author). Only
 * an upload of that author is deleted, and not while another thread or reply
 * of theirs still shows it.
 */
export async function deletePostImages(images: PostImage[]): Promise<void> {
    if (images.length === 0) return
    try {
        const env = cloudflareEnv()
        // Off Workers (next dev, next start, tests) /api/upload answers 503, so no upload exists.
        if (!env) return
        if (!env.UPLOADS) {
            console.error('[post-images] UPLOADS binding is missing; files left behind')
            return
        }
        const keys = await unreferencedUploadKeys(images)
        if (keys.length > 0) await deleteUploadKeys(env.UPLOADS, keys)
    } catch (error) {
        console.error('[post-images] deleting uploaded files failed; files left behind:', error)
    }
}
