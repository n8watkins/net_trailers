/**
 * Request bodies and queries of the admin API, validated with zod so a bad
 * request gets a 400 instead of an internal error.
 */

import { z } from 'zod'

const userId = z.string().trim().min(1).max(100)

/** POST /api/admin/jobs/[name] */
export const jobRunBody = z.object({ scope: z.enum(['admin', 'all']) }).strict()

/** GET /api/admin/activity */
export const activityQuery = z.object({
    type: z.enum(['all', 'login', 'view']).default('all'),
    period: z.enum(['week', 'month']).default('month'),
    userId: userId.optional(),
})

/** The [id] of /api/admin/reports/[id]/dismiss and /remove */
export const reportIdParam = z.string().trim().min(1).max(100)
