import { itineraryDate, type TripItinerary } from '@cc/types'
import { Lock } from 'lucide-react'
import { dayDate } from '@/lib/format'
import { RichText } from './RichText'
import { SectionPhotos } from './TripSectionView'

/** "Day 2 · Sat, Mar 13": the day's place in the trip and its date. */
export const dayLabel = (startDate: string, n: number) =>
  startDate ? `Day ${n} · ${dayDate(itineraryDate(startDate, n))}` : `Day ${n}`

/**
 * The trip page's Itinerary (issue #174): one card per day, in the key dates' style, with the day's plans (a time and a
 * line) and its photos. Guests get only the trip's own days (itineraryForGuests). One for accepted guests only says so,
 * as only they (and the organizer's preview) ever get one.
 */
export function ItineraryView({
  itinerary,
  startDate,
}: {
  itinerary: TripItinerary
  startDate: string
}) {
  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="text-[26px] font-extrabold">Itinerary</h2>
      {itinerary.acceptedOnly && (
        <span className="-mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-royal-pale px-3 py-1 text-[13px] font-semibold text-royal">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Only accepted guests see this
        </span>
      )}
      <ol className="flex flex-col gap-3">
        {itinerary.days.map((day, i) => (
          <li key={i} className="flex flex-col gap-3 rounded-[14px] bg-white px-[18px] py-4">
            <div className="flex flex-col">
              <span className="text-sm font-semibold uppercase tracking-wide text-royal">
                {dayLabel(startDate, i + 1)}
              </span>
              {day.title && (
                <h3 className="break-words text-[19px] font-bold text-ink">{day.title}</h3>
              )}
            </div>
            {day.plans.length > 0 && (
              <ul className="flex flex-col">
                {day.plans.map((p, j) => (
                  <li
                    key={j}
                    className="flex gap-4 border-t border-rule py-2.5 first:border-t-0 first:pt-0 last:pb-0"
                  >
                    {/* A day with no times at all leaves out the time column. */}
                    {day.plans.some((q) => q.time) && (
                      <span className="w-[84px] shrink-0 font-semibold text-royal">{p.time}</span>
                    )}
                    <RichText text={p.text} className="min-w-0 flex-1 text-body" />
                  </li>
                ))}
              </ul>
            )}
            {/* A blank day between planned ones keeps the day numbers honest. */}
            {!day.title && day.plans.length === 0 && day.photos.length === 0 && (
              <p className="text-muted">Nothing planned yet.</p>
            )}
            <SectionPhotos photos={day.photos} label={dayLabel(startDate, i + 1)} />
          </li>
        ))}
      </ol>
    </section>
  )
}
