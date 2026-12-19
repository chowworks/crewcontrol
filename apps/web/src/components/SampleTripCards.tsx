import type { TripSummary } from '@cc/types'
import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SampleTripBadge } from '@/components/SampleTripBadge'
import { api } from '@/lib/api'
import { dateRange } from '@/lib/format'

export type SampleLook = 'card' | 'feature'

/**
 * The sample trips as cards that open each trip page, for the home page and the limited preview page. The home page
 * uses the feature look: one large trip and two smaller, each with a Preview this trip button.
 */
export function SampleTripCards({
  children,
  look = 'card',
}: {
  children: React.ReactNode
  look?: SampleLook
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
    <section
      id="sample-trips"
      className={`mx-auto max-w-[1120px] scroll-mt-4 px-5 pt-16 ${look === 'card' ? '' : 'pb-16'}`}
    >
      {children}
      {look === 'feature' ? (
        <FeatureLook trips={trips} />
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((t) => (
            <li key={t.id}>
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
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* The home page's look: the trip with a real photo large, the other two beside it (owner's pick, 2026-12-18). */
function FeatureLook({ trips }: { trips: TripSummary[] }) {
  const main = trips.find((t) => t.coverUrl?.startsWith('http')) ?? trips[0]
  const rest = trips.filter((t) => t !== main)
  return (
    <div className="mt-8 grid gap-4 md:grid-cols-[1.6fr_1fr]">
      <FeatureCard trip={main} big />
      <div className="grid gap-4">
        {rest.map((t) => (
          <FeatureCard key={t.id} trip={t} />
        ))}
      </div>
    </div>
  )
}

function FeatureCard({ trip: t, big }: { trip: TripSummary; big?: boolean }) {
  return (
    <Link
      to={`/t/${t.slug}`}
      className={`group relative flex flex-col justify-end overflow-hidden rounded-[24px] bg-placeholder text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-royal ${
        big ? 'min-h-[360px] md:min-h-[520px]' : 'min-h-[220px]'
      }`}
    >
      {t.coverUrl && (
        <img
          src={t.coverUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-transparent" />
      <SampleTripBadge className="absolute left-4 top-4 z-10" />
      <span className="relative flex flex-wrap items-end justify-between gap-3 p-5">
        <span className="flex flex-col">
          <span
            className={`font-display font-extrabold leading-tight ${big ? 'text-3xl' : 'text-xl'}`}
          >
            {t.name}
          </span>
          <span className="text-sm text-white/80">
            {t.destination} · {dateRange(t.startDate, t.endDate)}
          </span>
        </span>
        <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-marigold px-4 font-semibold text-ink">
          Preview this trip
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </span>
    </Link>
  )
}
