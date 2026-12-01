import { and, count, desc, eq, sql } from 'drizzle-orm'

import { ContentTables, type RankingRow, type ReportRow } from '@/components/admin/ContentTables'
import { AdminPageHeader } from '@/components/admin/shell/AdminPageHeader'
import { CARD } from '@/components/admin/shell/ui'
import { db } from '@/db'
import {
    contentReports,
    pollVotes,
    polls,
    rankingComments,
    rankings,
    threadReplies,
    threads,
} from '@/db/schema'

// Read on the server: app/admin/layout.tsx has already checked the admin.
export const dynamic = 'force-dynamic'

/** Where a reported item lives on the site (a reply lives on its thread). */
function reportHref(type: string, id: string, replyThreadId: string | null): string | null {
    if (type === 'ranking') return `/rankings/${id}`
    if (type === 'thread') return `/community/thread/${id}`
    if (type === 'poll') return `/community/polls/${id}`
    if (type === 'reply' && replyThreadId) return `/community/thread/${replyThreadId}`
    return null
}

const SHORT_EXCERPT = 80
function excerpt(text: string | null): string | null {
    if (!text) return null
    const flat = text.replace(/\s+/g, ' ').trim()
    return flat.length > SHORT_EXCERPT ? `${flat.slice(0, SHORT_EXCERPT - 1)}...` : flat
}

export default async function ContentPage() {
    const one = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0
    const [
        rankingTotal,
        rankingPublic,
        comments,
        threadTotal,
        replies,
        pollTotal,
        votes,
        openReports,
        recentRankings,
        reports,
    ] = await Promise.all([
        one(db.select({ n: count() }).from(rankings)),
        one(db.select({ n: count() }).from(rankings).where(eq(rankings.isPublic, true))),
        one(db.select({ n: count() }).from(rankingComments)),
        one(db.select({ n: count() }).from(threads)),
        one(db.select({ n: count() }).from(threadReplies)),
        one(db.select({ n: count() }).from(polls)),
        one(db.select({ n: count() }).from(pollVotes)),
        one(
            db
                .select({ n: count() })
                .from(contentReports)
                .where(eq(contentReports.status, 'pending'))
        ),
        db
            .select({
                id: rankings.id,
                title: rankings.title,
                owner: rankings.userUsername,
                ownerName: rankings.userName,
                isPublic: rankings.isPublic,
                itemCount: rankings.itemCount,
                likes: rankings.likes,
                views: rankings.views,
                createdAt: rankings.createdAt,
            })
            .from(rankings)
            .orderBy(desc(rankings.createdAt))
            .limit(200),
        db
            .select({
                id: contentReports.id,
                contentId: contentReports.contentId,
                contentType: contentReports.contentType,
                reason: contentReports.reason,
                details: contentReports.details,
                reporterName: contentReports.reporterName,
                status: contentReports.status,
                createdAt: contentReports.createdAt,
                reviewedAt: contentReports.reviewedAt,
                // What the reported item says, and (for a reply) where it lives; null once deleted.
                itemText: sql<
                    string | null
                >`coalesce(${threads.title}, ${polls.question}, ${threadReplies.content})`,
                replyThreadId: threadReplies.threadId,
            })
            .from(contentReports)
            .leftJoin(
                threads,
                and(
                    eq(contentReports.contentType, 'thread'),
                    eq(threads.id, contentReports.contentId)
                )
            )
            .leftJoin(
                polls,
                and(eq(contentReports.contentType, 'poll'), eq(polls.id, contentReports.contentId))
            )
            .leftJoin(
                threadReplies,
                and(
                    eq(contentReports.contentType, 'reply'),
                    eq(threadReplies.id, contentReports.contentId)
                )
            )
            .orderBy(desc(contentReports.createdAt))
            .limit(200),
    ])

    const tiles = [
        { label: 'Rankings', value: rankingTotal, sub: `${rankingPublic} public` },
        { label: 'Ranking comments', value: comments },
        { label: 'Threads', value: threadTotal, sub: `${replies} replies` },
        { label: 'Polls', value: pollTotal, sub: `${votes} votes` },
        { label: 'Open reports', value: openReports, tone: openReports > 0 },
    ]

    const rankingRows: RankingRow[] = recentRankings.map((r) => ({
        ...r,
        owner: r.owner ?? r.ownerName ?? 'Unknown',
    }))
    const reportRows: ReportRow[] = reports.map(({ itemText, replyThreadId, ...r }) => {
        const gone = itemText === null
        return {
            ...r,
            reporterName: r.reporterName ?? null,
            itemExcerpt: excerpt(itemText),
            itemGone: gone,
            href: gone ? null : reportHref(r.contentType, r.contentId, replyThreadId),
        }
    })

    return (
        <>
            <AdminPageHeader
                title="Content and Rankings"
                lead="What people made on the site. Open an item to see it as visitors do."
            />
            <dl className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                {tiles.map((t) => (
                    <div key={t.label} className={`${CARD} px-4 py-3`}>
                        <dt className="text-[13px] text-gray-400">{t.label}</dt>
                        <dd
                            className={`text-xl font-semibold tabular-nums ${t.tone ? 'text-amber-300' : 'text-white'}`}
                        >
                            {t.value}
                        </dd>
                        {t.sub && <dd className="text-[13px] text-gray-500">{t.sub}</dd>}
                    </div>
                ))}
            </dl>
            <ContentTables rankings={rankingRows} reports={reportRows} />
        </>
    )
}
