import { next } from '@vercel/functions'
import type { PublicGift, PublicTrip } from '@cc/types'
import { giftSharePage, isPreviewBot, tripSharePage } from './src/lib/share-preview.js'

/**
 * Vercel Routing Middleware: when an app fetches a trip page to draw its link preview, answer with the trip's own
 * name, dates and cover photo; for a gift link (issue #124), the gift's. People, and anything that goes wrong, get the
 * page as it is. Search engines may list only the sample trips: a real trip and every gift link answer "noindex".
 */
export const config = { matcher: ['/t/:slug', '/gift/:token'] }

const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }

export default async function middleware(request: Request): Promise<Response> {
  if (!isPreviewBot(request.headers.get('user-agent'))) return next()
  try {
    const url = new URL(request.url)
    const [, kind, key] = url.pathname.split('/')
    const slug = decodeURIComponent(key ?? '')
    const api = process.env.VITE_API_URL
    if (!slug || !api) return next()
    if (kind === 'gift') {
      const [page, res] = await Promise.all([
        fetch(new URL('/index.html', url), { signal: AbortSignal.timeout(3000) }),
        fetch(`${api}/api/public/gifts/${encodeURIComponent(slug)}`, {
          signal: AbortSignal.timeout(3000),
        }),
      ])
      if (!page.ok || !res.ok) return next()
      const gift = (await res.json()) as PublicGift
      return new Response(giftSharePage(await page.text(), gift, url.href), {
        headers: { ...HTML_HEADERS, 'x-robots-tag': 'noindex' },
      })
    }
    const [page, res] = await Promise.all([
      fetch(new URL('/index.html', url), { signal: AbortSignal.timeout(3000) }),
      fetch(`${api}/api/public/trips/${encodeURIComponent(slug)}`, {
        signal: AbortSignal.timeout(3000),
      }),
    ])
    // An unknown or unpublished trip keeps Travel HQ's own preview.
    if (!page.ok || !res.ok) return next()
    const trip = (await res.json()) as PublicTrip
    return new Response(tripSharePage(await page.text(), trip, url.href), {
      headers: trip.isSample ? HTML_HEADERS : { ...HTML_HEADERS, 'x-robots-tag': 'noindex' },
    })
  } catch {
    return next()
  }
}
