import { NextRequest, NextResponse } from 'next/server'
import { SmartSearchAPIRequest } from '../../../types/smartSearch'
import { buildInitialPrompt, buildFollowUpPrompt } from '../../../utils/gemini/promptBuilder'
import { parseGeminiResponse, enrichWithTMDB } from '../../../utils/gemini/responseParser'
import { getAiVisitor } from '@/lib/aiVisitor'
import { consumeAiQuota, quotaExhaustedMessage, refundAiQuota } from '@/lib/aiQuota'
import { sanitizeInput } from '@/utils/inputSanitization'
import { apiLog, apiError } from '@/utils/debugLogger'
import { routeGeminiRequest, extractGeminiText } from '@/lib/geminiRouter'
import { resolveChildSafety } from '@/lib/childSafetyServer'
import { filterWhenChildSafe } from '@/utils/childSafetyFilter'

export async function POST(request: NextRequest) {
    // Set once a unit of the visitor's daily AI quota is spent, so any failure
    // after that gives it back.
    let spentQuotaKey: string | null = null
    try {
        const visitor = await getAiVisitor(request)
        const userId = visitor.userId
        const body: SmartSearchAPIRequest = await request.json()
        const { query, mode } = body

        // Cap what goes into the prompt: the last 10 turns (2000 characters each)
        // and 50 existing titles (200 characters each).
        const conversationHistory = (
            Array.isArray(body.conversationHistory) ? body.conversationHistory : []
        )
            .filter(
                (m) =>
                    m &&
                    (m.role === 'user' || m.role === 'assistant') &&
                    typeof m.content === 'string'
            )
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
        const existingMovies = (Array.isArray(body.existingMovies) ? body.existingMovies : [])
            .filter((m) => m && typeof m.title === 'string')
            .slice(0, 50)
            .map((m) => ({
                title: m.title.slice(0, 200),
                year: typeof m.year === 'string' ? m.year.slice(0, 10) : '',
            }))

        if (!query || !mode) {
            return NextResponse.json(
                { error: 'Missing required fields: query, mode' },
                { status: 400 }
            )
        }

        // Sanitize user query (allow queries with 1+ characters for smart search)
        const queryResult = sanitizeInput(query, 1, 500) // Min 1 char, max 500 chars
        if (!queryResult.isValid) {
            return NextResponse.json({ error: queryResult.error }, { status: 400 })
        }
        const sanitizedQuery = queryResult.sanitized

        const apiKey = process.env.GEMINI_API_KEY
        if (!apiKey) {
            apiError('GEMINI_API_KEY not configured')
            return NextResponse.json(
                { error: 'AI search is unavailable right now', code: 'AI_UNAVAILABLE' },
                { status: 503 }
            )
        }

        const quota = await consumeAiQuota(visitor.key)
        if (!quota.allowed) {
            return NextResponse.json(
                { error: quotaExhaustedMessage(quota), code: 'AI_QUOTA', quota },
                { status: 429 }
            )
        }
        spentQuotaKey = visitor.key

        const isFollowUp = conversationHistory.length > 0 || existingMovies.length > 0
        const prompt = isFollowUp
            ? buildFollowUpPrompt(sanitizedQuery, mode, conversationHistory, existingMovies)
            : buildInitialPrompt(sanitizedQuery, mode)

        apiLog('[AI Suggestions] Existing movies count:', existingMovies.length, { userId })
        apiLog('[AI Suggestions] Sending prompt to Gemini:', {
            mode,
            isFollowUp,
            query: sanitizedQuery,
            userId,
        })

        // Call Gemini API with multi-model router
        const result = await routeGeminiRequest(
            {
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 4000,
                    // JSON only, so the reply always parses (utils/gemini/responseParser.ts)
                    responseMimeType: 'application/json',
                },
            },
            apiKey
        )

        if (!result.success) {
            // Upstream failure (invalid key, quota, outage): log the detail, tell the
            // client only that AI search is unavailable so it can offer regular search.
            apiError('[AI Suggestions] Gemini router error:', result.error)
            await refundAiQuota(visitor.key).catch(() => undefined)
            spentQuotaKey = null
            return NextResponse.json(
                { error: 'AI search is unavailable right now', code: 'AI_UNAVAILABLE' },
                { status: 503 }
            )
        }

        const text = extractGeminiText(result.data)

        if (!text) {
            throw new Error('No response from Gemini')
        }

        apiLog('[AI Suggestions] Gemini response received', { userId })

        const parsed = parseGeminiResponse(text)

        apiLog('[AI Suggestions] Parsed response:', {
            rowName: parsed.rowName,
            mediaType: parsed.mediaType,
            movieCount: parsed.movies.length,
            genreFallback: parsed.genreFallback,
            emoji: parsed.emoji,
            color: parsed.color,
            userId,
        })

        // Child Safety Mode (lib/childSafetyServer.ts): the server decides.
        const enrichedResults = await filterWhenChildSafe(
            await resolveChildSafety((body as { childSafetyMode?: unknown }).childSafetyMode),
            await enrichWithTMDB(parsed.movies, parsed.mediaType),
            process.env.TMDB_API_KEY ?? ''
        )

        apiLog('[AI Suggestions] Enriched with TMDB:', {
            foundCount: enrichedResults.length,
            requestedCount: parsed.movies.length,
            userId,
        })

        return NextResponse.json({
            results: enrichedResults,
            generatedName: parsed.rowName,
            genreFallback: parsed.genreFallback,
            mediaType: parsed.mediaType,
            emoji: parsed.emoji,
            color: parsed.color,
            _meta: result.metadata, // Include router metadata
            quota,
        })
    } catch (error) {
        apiError('[AI Suggestions] Error:', error)
        if (spentQuotaKey) await refundAiQuota(spentQuotaKey).catch(() => undefined)
        return NextResponse.json(
            { error: 'AI search is unavailable right now', code: 'AI_UNAVAILABLE' },
            { status: 503 }
        )
    }
}
