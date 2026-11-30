import { NextRequest, NextResponse } from 'next/server'
import {
    generateSmartSuggestions,
    type Suggestion,
    type SuggestionResult,
} from '../../../utils/smartRowSuggestions'
import { getAiVisitor } from '@/lib/aiVisitor'
import { consumeAiQuota, refundAiQuota, type ConsumeResult } from '@/lib/aiQuota'
import { analyzeText, type MovieRecommendation, type TextAnalysis } from '@/lib/gemini/analyzeText'
import { TMDBApiClient } from '@/utils/tmdbApi'
import { sanitizeInput } from '@/utils/inputSanitization'
import { apiError, apiWarn } from '@/utils/debugLogger'
import { routeGeminiRequest, extractGeminiText, FLASH_LITE_PRIORITY } from '@/lib/geminiRouter'

export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const { rawText, seed } = body
        let mediaType = body.mediaType || 'both'

        // Sanitize rawText - required now that we don't have entities
        if (!rawText || rawText.trim().length < 5) {
            return NextResponse.json(
                { error: 'Query text is required (minimum 5 characters)' },
                { status: 400 }
            )
        }

        const textResult = sanitizeInput(rawText, 5, 500)
        if (!textResult.isValid) {
            return NextResponse.json({ error: textResult.error }, { status: 400 })
        }
        const sanitizedRawText = textResult.sanitized

        // One smart suggestion = one unit of the visitor's AI quota, spent before
        // any Gemini call. Without quota (or a key) the result is TMDB-only and
        // says so in `ai`, rather than silently degrading.
        const apiKey = process.env.GEMINI_API_KEY
        let quota: ConsumeResult | null = null
        let ai: 'used' | 'limit' | 'unavailable' = 'unavailable'
        let geminiInsights: Awaited<ReturnType<typeof analyzeText>> | null = null
        if (apiKey) {
            const visitorKey = (await getAiVisitor(request)).key
            quota = await consumeAiQuota(visitorKey)
            if (quota.allowed) {
                try {
                    geminiInsights = await analyzeText(sanitizedRawText, mediaType, apiKey)
                    ai = 'used'
                    if (geminiInsights.mediaType) {
                        mediaType = geminiInsights.mediaType
                    }
                } catch (error) {
                    apiWarn('Gemini analysis failed, continuing with TMDB only:', error)
                    await refundAiQuota(visitorKey).catch(() => undefined)
                }
            } else {
                ai = 'limit'
            }
        }

        if (!['movie', 'tv', 'both'].includes(mediaType)) {
            mediaType = 'both'
        }

        const inputData = { entities: [], mediaType, rawText: sanitizedRawText }
        const tmdbResult = await generateSmartSuggestions(inputData, seed)

        const mergedResult = geminiInsights
            ? await mergeGeminiInsights(tmdbResult, geminiInsights, mediaType)
            : { ...tmdbResult, mediaType }

        if (ai === 'used') {
            try {
                const nameResult = await generateCreativeRowName(
                    request.nextUrl.origin,
                    sanitizedRawText,
                    mediaType
                )
                if (nameResult) {
                    mergedResult.rowNames = [nameResult, ...(mergedResult.rowNames || [])].slice(
                        0,
                        3
                    )
                }
            } catch (error) {
                apiWarn('Failed to generate creative name, using defaults:', error)
            }
        }

        return NextResponse.json({ ...mergedResult, ai, quota })
    } catch (error) {
        apiError('Smart suggestions error:', error)
        return NextResponse.json({ error: 'Failed to generate suggestions' }, { status: 500 })
    }
}

async function generateCreativeRowName(
    origin: string,
    rawText: string,
    mediaType: string
): Promise<string | null> {
    if (!rawText) {
        return null
    }

    const context = rawText

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) return null

    const prompt = `You are the COOLEST content curator who creates row names that SHOCK and DELIGHT users.

Context: "${context}"
Media Type: ${mediaType}

Create ONE ultra-creative, surprisingly witty row name (1-3 words MAX) that:
- Makes people go "WOW that's so cool!"
- Uses internet slang, memes, pop culture
- Sounds like a cool friend, not corporate marketing

Examples of the vibe:
- "THE GOAT"
- "Peak Scorsese"
- "Certified Bangers"
- "Chef's Kiss"
- "Built Different"
- "No Skips"
- "Unhinged Energy"

For this selection, create a name that's SO surprisingly cool it delights the user.

Response: Just the name, nothing else.`

    try {
        // Use multi-model router with automatic fallback (prioritize Flash-Lite for high-frequency name generation)
        const result = await routeGeminiRequest(
            {
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    temperature: 0.95,
                    maxOutputTokens: 50,
                },
            },
            apiKey,
            FLASH_LITE_PRIORITY // Use Flash-Lite first for 1,000 RPD quota
        )

        if (!result.success) return null

        const name = extractGeminiText(result.data)?.trim()

        return name
            ? name
                  .replace(/^["']|["']$/g, '')
                  .replace(/\*\*/g, '')
                  .trim()
            : null
    } catch (error) {
        apiError('Creative name generation error:', error)
        return null
    }
}

async function mergeGeminiInsights(
    tmdbResult: SuggestionResult,
    geminiInsights: TextAnalysis,
    mediaType: string
): Promise<SuggestionResult & { mediaType: string }> {
    const { suggestions, rowNames } = tmdbResult
    const mergedSuggestions: Suggestion[] = [...suggestions]

    if (geminiInsights.genreIds && geminiInsights.genreIds.length > 0) {
        mergedSuggestions.push({
            type: 'genre',
            value: geminiInsights.genreIds,
            confidence: 95,
            reason: 'AI detected these genres from your description',
            source: 'gemini',
        })
    }

    if (geminiInsights.movieRecommendations && geminiInsights.movieRecommendations.length > 0) {
        try {
            const tmdbIds = await searchTMDBForTitles(
                geminiInsights.movieRecommendations,
                mediaType
            )

            if (tmdbIds.length > 0) {
                mergedSuggestions.push({
                    type: 'content_list',
                    value: tmdbIds,
                    source: 'gemini',
                    confidence: 90,
                    reason: 'AI-recommended titles based on your vibe',
                })
            }
        } catch (error) {
            apiWarn('Failed to merge Gemini movie recommendations:', error)
        }
    }

    return {
        ...tmdbResult,
        suggestions: mergedSuggestions,
        rowNames,
        mediaType,
    }
}

async function searchTMDBForTitles(
    recommendations: MovieRecommendation[],
    mediaType: string
): Promise<number[]> {
    const tmdb = TMDBApiClient.getInstance()
    const ids: number[] = []

    for (const rec of recommendations.slice(0, 10)) {
        try {
            const searchEndpoint =
                mediaType === 'tv'
                    ? '/search/tv'
                    : mediaType === 'movie'
                      ? '/search/movie'
                      : '/search/multi'

            const result = await tmdb.fetch<{ results?: Array<{ id?: number }> }>(searchEndpoint, {
                query: rec.title,
                year: rec.year,
            })

            const match = result?.results?.[0]
            if (match?.id) {
                ids.push(match.id)
            }
        } catch (error) {
            apiWarn('TMDB title lookup failed for', rec.title, error)
        }
    }

    return ids
}
