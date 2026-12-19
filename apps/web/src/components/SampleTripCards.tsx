import type { TripSummary } from '@cc/types'
import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SampleTripBadge } from '@/components/SampleTripBadge'
import { api } from '@/lib/api'
import { dateRange } from '@/lib/format'

/**
 * The sample trips as cards that open each trip page, for the home page and the limited preview page. The home page
 * uses the flyer look: the cover fills a tall card with the name over it, like the trip's own flyer.
 */
export function SampleTripCards({
  children,
  look = 'card',
}: {
  children: React.ReactNode
  look?: 'card' | 'flyer'
}) {
  const [trips, setTrips] = useState<TripSummary[]>([])

  useEffect(() => {
    api
      .listSampleTrips()
      .then(setTrips)
      .catch(() => setTrips([]))
  }, [])

  if (trips.length === 0) return null
  return (
    <section id="sample-trips" className="mx-auto max-w-[1120px] scroll-mt-4 px-5 pt-16">
      {children}
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {trips.map((t) => (
          <li key={t.id}>
            {look === 'flyer' ? (
              <FlyerCard trip={t} />
            ) : (
              <Link
                to={`/t/${t.slug}`}
                className="group block overflow-hidden rounded-2xl bg-white shadow-card focus:outline-none focus-visible:ring-4 focus-visible:ring-royal"
              >
                <div className="relative h-44 overflow-hidden bg-placeholder">
                  <SampleTripBadge className="absolute left-3 top-3 z-10" />
                  {t.coverUrl && (
                    <img
                      src={t.coverUrl}
                      alt=""
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1 p-4">
                  <h3 className="text-lg font-extrabold leading-tight">{t.name}</h3>
                  <p className="text-sm text-muted">
                    {t.destination} · {dateRange(t.startDate, t.endDate)}
                  </p>
                </div>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A sample trip drawn like its flyer: full photo, dark fade, the name in white, and a clear "open it" button. */
function FlyerCard({ trip: t }: { trip: TripSummary }) {
  return (
    <Link
      to={`/t/${t.slug}`}
      className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-[24px] bg-placeholder text-white shadow-[0_16px_40px_rgba(15,28,46,0.18)] focus:outline-none focus-visible:ring-4 focus-visible:ring-royal"
    >
      {t.coverUrl && (
        <img
          src={t.coverUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent" />
      <SampleTripBadge className="absolute left-4 top-4 z-10" />
      <span className="relative flex flex-col gap-2 p-5">
        <span className="font-display text-2xl font-extrabold leading-tight">{t.name}</span>
        <span className="text-sm text-white/80">
          {t.destination} · {dateRange(t.startDate, t.endDate)}
        </span>
        <span className="mt-2 inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl bg-marigold px-4 font-semibold text-ink transition group-hover:brightness-95">
          See the trip page
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </span>
    </Link>
  )
}
