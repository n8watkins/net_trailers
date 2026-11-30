import { NextRequest, NextResponse } from 'next/server'
import { isNumericId } from '@/lib/numericId'
import { apiError } from '../../../../utils/debugLogger'
import { childSafetyForRequest } from '@/lib/childSafetyServer'
import { childSafetyBlocked, isChildSafe } from '@/utils/childSafetyFilter'

const API_KEY = process.env.TMDB_API_KEY
const BASE_URL = 'https://api.themoviedb.org/3'

// Cache this route for 24 hours (person details don't change often)
export const revalidate = 86400

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    if (!API_KEY) {
        return NextResponse.json({ message: 'TMDB API key not configured' }, { status: 500 })
    }

    const { id: personId } = await params

    if (!personId) {
        return NextResponse.json({ message: 'Person ID is required' }, { status: 400 })
    }
    if (!isNumericId(personId)) {
        return NextResponse.json({ message: 'Person ID must be numeric' }, { status: 400 })
    }

    try {
        // Fetch person details from TMDB
        const url = `${BASE_URL}/person/${personId}?api_key=${API_KEY}&language=en-US`

        // TMDB data changes slowly: keep it in the data cache (R2 on the Worker) for an hour
        const response = await fetch(url, { next: { revalidate: 3600 } })

        if (!response.ok) {
            throw new Error(`TMDB API error: ${response.status}`)
        }

        const data = await response.json()

        // Child Safety Mode (lib/childSafetyServer.ts): no adult performers.
        if (
            (await childSafetyForRequest(request)) &&
            !(await isChildSafe({ ...data, media_type: 'person' }, API_KEY))
        ) {
            return childSafetyBlocked()
        }

        return NextResponse.json(data, {
            status: 200,
            headers: {
                'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
            },
        })
    } catch (error) {
        apiError('TMDB API error:', error)
        return NextResponse.json({ message: 'Failed to fetch person details' }, { status: 500 })
    }
}
