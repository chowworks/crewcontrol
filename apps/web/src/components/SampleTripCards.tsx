import type { TripSummary } from '@cc/types'
import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SampleTripBadge } from '@/components/SampleTripBadge'
import { api } from '@/lib/api'
import { dateRange } from '@/lib/format'

export type SampleLook = 'card' | 'flyer' | 'phone' | 'postcard' | 'feature'

// DESIGN EXPERIMENT, review only: ?samples=a|b|c on the homepage tries other looks for the sample trips. Keep the
// owner's pick, delete the rest and this list.
export const SAMPLE_LOOKS: Record<string, SampleLook> = { a: 'phone', b: 'postcard', c: 'feature' }
export const SAMPLE_OPTIONS = [
  { key: 'a', label: 'A' },
  { key: 'b', label: 'B' },
  { key: 'c', label: 'C' },
]

/**
 * The sample trips as cards that open each trip page, for the home page and the limited preview page. The home page
 * uses the flyer look: the cover fills a tall card with the name over it, like the trip's own flyer.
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
      {look === 'phone' ? (
        <PhoneLook trips={trips} />
      ) : look === 'postcard' ? (
        <PostcardLook trips={trips} />
      ) : look === 'feature' ? (
        <FeatureLook trips={trips} />
      ) : (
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
      )}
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

const OPEN =
  'inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl bg-royal px-4 font-semibold text-white transition group-hover:bg-royal-dark'

/* Experiment A: each sample trip inside a phone, the way a guest opens it from the group chat. */
function PhoneLook({ trips }: { trips: TripSummary[] }) {
  return (
    <ul className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
      {trips.map((t) => (
        <li key={t.id} className="flex justify-center">
          <Link
            to={`/t/${t.slug}`}
            className="group flex w-full max-w-[300px] flex-col items-center gap-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-royal"
          >
            <span className="relative block w-full overflow-hidden rounded-[40px] border-[10px] border-ink bg-white shadow-[0_20px_50px_rgba(15,28,46,0.22)] transition-transform duration-300 group-hover:-translate-y-1">
              <span className="absolute left-1/2 top-2 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
              <span className="relative block h-48 bg-placeholder">
                {t.coverUrl && (
                  <img src={t.coverUrl} alt="" className="h-full w-full object-cover" />
                )}
                <SampleTripBadge className="absolute bottom-3 left-3" />
              </span>
              <span className="flex flex-col gap-2 p-4 text-left">
                <span className="font-display text-lg font-extrabold leading-tight">{t.name}</span>
                <span className="text-xs text-muted">
                  {t.destination} · {dateRange(t.startDate, t.endDate)}
                </span>
                <span className="mt-1 h-2 w-4/5 rounded-full bg-rule" />
                <span className="h-2 w-3/5 rounded-full bg-rule" />
                <span className="mt-2 grid h-10 place-items-center rounded-xl bg-royal text-sm font-semibold text-white">
                  I want to join
                </span>
              </span>
            </span>
            <span className={OPEN}>
              Open this trip
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* Experiment B: postcards, slightly tilted, each with its own Open button. */
function PostcardLook({ trips }: { trips: TripSummary[] }) {
  const tilt = ['-rotate-2', 'rotate-1', '-rotate-1']
  return (
    <ul className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
      {trips.map((t, i) => (
        <li key={t.id}>
          <Link
            to={`/t/${t.slug}`}
            className={`group flex flex-col gap-3 bg-white p-3 pb-5 shadow-[0_14px_34px_rgba(15,28,46,0.16)] transition-transform duration-300 hover:rotate-0 hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-royal ${tilt[i % 3]}`}
          >
            <span className="relative block aspect-[3/2] overflow-hidden bg-placeholder">
              {t.coverUrl && <img src={t.coverUrl} alt="" className="h-full w-full object-cover" />}
              <SampleTripBadge className="absolute right-2 top-2" />
            </span>
            <span className="flex items-end justify-between gap-3 px-1">
              <span className="flex flex-col">
                <span className="font-display text-xl font-extrabold leading-tight">{t.name}</span>
                <span className="text-sm text-muted">
                  {t.destination} · {dateRange(t.startDate, t.endDate)}
                </span>
              </span>
            </span>
            <span className={`${OPEN} mx-1`}>
              Open this trip
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* Experiment C: the trip with a real photo large, the other two beside it. */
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
          Open this trip
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </span>
    </Link>
  )
}
