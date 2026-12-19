import type { OrganizerTrip } from '@cc/types'
import { Copy, ExternalLink, FileImage, Megaphone, Share } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useToast } from '@/components/Toast'

// Drawn 36px tall, as Request a feature is; the ::after keeps the tap area at 44px.
const small =
  'relative inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-royal px-3 text-sm font-semibold after:absolute after:-inset-1'
const outline = `${small} bg-white text-royal hover:bg-royal-pale`

/**
 * Above Actions on Trip Control: the trip's cover photo, the trip page's link to copy into the crew's text thread, and
 * the flyer and Share to Instagram (issue #190), on royal-pale as "Missing something" is (owner's decision, 2026-11-01).
 */
export function TripLinkCard({
  trip,
  onFlyer,
  onInstagram,
}: {
  trip: OrganizerTrip
  onFlyer: () => void
  onInstagram: () => void
}) {
  const toast = useToast()
  const url = `${window.location.origin}/t/${trip.slug}`
  const cover = trip.photos[0]?.url
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      toast({ text: 'Trip link copied.' })
    } catch {
      // Some browsers refuse the clipboard; the link is right there to select by hand.
    }
  }
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-2xl bg-royal-pale p-3 pr-4">
      {cover ? (
        <img src={cover} alt="" className="h-16 w-24 shrink-0 rounded-xl object-cover" />
      ) : (
        <span className="grid h-16 w-24 shrink-0 place-items-center rounded-xl bg-white">
          <Megaphone className="h-6 w-6 text-royal" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-[1_1_180px]">
        <h2 className="font-extrabold text-ink">
          {trip.published ? 'Advertise your trip' : 'Your trip link'}
        </h2>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="block truncate text-sm font-semibold text-royal hover:underline"
        >
          {url.replace(/^https?:\/\//, '')}
        </a>
        {!trip.published && (
          <p className="text-sm text-body">
            Guests can open it once the trip is published.{' '}
            <Link to={`/organize/${trip.id}?step=6`} className="font-semibold text-royal underline">
              Publish the trip
            </Link>
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copy}
          className={`${small} bg-royal text-white hover:bg-royal-dark`}
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          Copy link
        </button>
        <button type="button" onClick={onFlyer} className={outline}>
          <FileImage className="h-4 w-4" aria-hidden="true" />
          Flyer
        </button>
        <button
          type="button"
          onClick={onInstagram}
          aria-label="Share to Instagram"
          className={outline}
        >
          <Share className="h-4 w-4" aria-hidden="true" />
          <InstagramGlyph />
          Instagram
        </button>
        <a href={url} target="_blank" rel="noreferrer" className={outline}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open
        </a>
      </div>
    </section>
  )
}

/** Instagram's glyph in its own colours (owner's pick, 2026-12-18): lucide has no brand icons. */
function InstagramGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <defs>
        <radialGradient id="instagram-glyph" cx="30%" cy="107%" r="150%">
          <stop offset="0" stopColor="#fdf497" />
          <stop offset="0.05" stopColor="#fdf497" />
          <stop offset="0.45" stopColor="#fd5949" />
          <stop offset="0.6" stopColor="#d6249f" />
          <stop offset="0.9" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#instagram-glyph)" />
      <rect
        x="6.5"
        y="6.5"
        width="11"
        height="11"
        rx="3.5"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12" r="2.6" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="16" cy="8" r="0.9" fill="#fff" />
    </svg>
  )
}
