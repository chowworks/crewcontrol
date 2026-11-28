import type { PublicGift, PublicTrip } from '@cc/types'
import { dateRange } from './format.js'

/**
 * A trip page's own link preview: its name, dates and cover photo in place of Travel HQ's (index.html). The Vercel
 * middleware (middleware.ts) serves it to the apps that draw previews; people get the page as it is.
 */

// The apps that fetch a link to draw its preview (iMessage sends facebookexternalhit and Twitterbot).
const PREVIEW_BOTS =
  /facebookexternalhit|facebot|twitterbot|slackbot|whatsapp|telegrambot|discordbot|linkedinbot|skypeuripreview|applebot|googlebot|bingbot|pinterest|redditbot|embedly|snapchat/i

export function isPreviewBot(userAgent: string | null): boolean {
  return !!userAgent && PREVIEW_BOTS.test(userAgent)
}

function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * index.html with the trip's title, description, address and picture in its preview tags: the trip's own preview
 * picture (drawn when it was saved, 1200 × 630), or its cover photo until it has one.
 */
export function tripSharePage(html: string, trip: PublicTrip, pageUrl: string): string {
  const title = trip.name
  const description = `${dateRange(trip.startDate, trip.endDate)} · ${trip.destination}. Hosted by ${trip.organizerName}.`
  const cover = trip.photos[0]
  // The picture's address may be the seed's own path, which preview apps need in full.
  const preview = trip.previewImage && new URL(trip.previewImage, pageUrl).href
  const image = preview || cover?.url
  const tags: Record<string, string> = {
    'og:title': title,
    'og:description': description,
    'og:url': pageUrl,
    'twitter:title': title,
    'twitter:description': description,
    ...(image && {
      'og:image': image,
      'og:image:alt': preview ? `${title}. ${description}` : cover?.caption || title,
      'twitter:image': image,
    }),
  }
  // The share image's size, when the cover photo stands in for it, is the photo's own.
  return withTags(html, title, tags, !preview && !!cover)
}

/** index.html with its title and preview tags replaced; `photoSize`: the picture is a photo of its own size. */
function withTags(html: string, title: string, tags: Record<string, string>, photoSize: boolean) {
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escape(title)} · Travel HQ</title>`)
  for (const [name, value] of Object.entries(tags)) {
    const attr = name.startsWith('og:') ? 'property' : 'name'
    out = out.replace(
      new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")[^"]*(")`),
      `$1${escape(value)}$2`
    )
  }
  if (photoSize) out = out.replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, '')
  return out
}

/**
 * A gift link's preview (issue #124). A surprise shows a wrapped gift and who it's from, never the trip: its picture is
 * one of Travel HQ's own (public/share/gift-<occasion>.png, 1200 × 630). One that isn't a surprise shows the trip's
 * cover with the gift in its title.
 */
export function giftSharePage(html: string, gift: PublicGift, pageUrl: string): string {
  const title = gift.surprise
    ? `${gift.occasion === 'birthday' ? `Happy birthday, ${gift.name}! ` : ''}${gift.giverName} sent you a gift`
    : `${gift.name}, your spot on ${gift.trip.name} is paid for`
  const description = gift.surprise
    ? 'Open it to see what’s inside.'
    : `A gift from ${gift.giverName}.`
  const photo = !gift.surprise && gift.trip.coverUrl
  const image = photo || new URL(`/share/gift-${gift.occasion}.png`, pageUrl).href
  return withTags(
    html,
    title,
    {
      'og:title': title,
      'og:description': description,
      'og:url': pageUrl,
      'twitter:title': title,
      'twitter:description': description,
      'og:image': image,
      'og:image:alt': gift.surprise ? 'A wrapped gift' : gift.trip.name,
      'twitter:image': image,
    },
    !!photo
  )
}
