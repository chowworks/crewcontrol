import type { PublicTrip } from '@cc/types'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import middleware from './middleware'

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
const googlebot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'

function serve(trip: Partial<PublicTrip>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) =>
      String(input).endsWith('/index.html')
        ? new Response(html)
        : new Response(
            JSON.stringify({
              name: 'Beach week',
              destination: 'Aruba',
              startDate: '2028-03-02',
              endDate: '2028-03-06',
              organizerName: 'Maya',
              photos: [],
              previewImage: null,
              ...trip,
            })
          )
    )
  )
}

const visit = (path: string) =>
  middleware(new Request(`https://travel-hq.app${path}`, { headers: { 'user-agent': googlebot } }))

describe('search engines and trip pages', () => {
  beforeEach(() => vi.stubEnv('VITE_API_URL', 'https://api.example.com'))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('keeps a real trip out of search results', async () => {
    serve({ isSample: false })
    expect((await visit('/t/kendras-30th')).headers.get('x-robots-tag')).toBe('noindex')
  })

  it('lets a sample trip be listed', async () => {
    serve({ isSample: true })
    expect((await visit('/t/aruba-2028')).headers.get('x-robots-tag')).toBeNull()
  })

  it('keeps a gift link out of search results', async () => {
    serve({})
    expect((await visit('/gift/abc123')).headers.get('x-robots-tag')).toBe('noindex')
  })
})
