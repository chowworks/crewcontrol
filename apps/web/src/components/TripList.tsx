import type { MyTripPlace } from '@cc/types'
import { Search } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { SampleTripBadge } from '@/components/SampleTripBadge'
import type { ListedTrip } from '@/lib/api'
import { dateRange } from '@/lib/format'
import { eraseDay } from '@/pages/DeleteTrip'

const owner = (t: ListedTrip) => (t.isSample ? 'Sample trip' : (t.ownerName ?? 'No owner yet'))

function Status({ t }: { t: ListedTrip }) {
  if (t.eraseOn)
    return (
      <span className="rounded-full bg-[#FEE4E2] px-2.5 py-0.5 text-xs font-semibold text-[#B42318]">
        Deleted · erases {eraseDay(t.eraseOn)}
      </span>
    )
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        t.published ? 'bg-royal-pale text-royal' : 'bg-ground text-muted'
      }`}
    >
      {t.published ? 'Published' : 'Draft'}
    </span>
  )
}

/** Your place on the trip, on Your trips: the host chip when you run it, royal when you're on it as a guest. */
const PLACES: Record<MyTripPlace, { label: string; style: string }> = {
  owner: { label: 'Owner', style: 'bg-marigold text-ink' },
  organizer: { label: 'Organizer', style: 'bg-marigold text-ink' },
  going: { label: 'Going', style: 'bg-royal text-white' },
  pending: { label: 'Pending', style: 'border border-royal text-royal' },
  waitlist: { label: 'Waitlist', style: 'border border-royal text-royal' },
  signed_up_others: { label: 'Signed up others', style: 'border border-royal text-royal' },
}

/** A trip you joined as a guest, not one you run. */
export const asGuest = (t: ListedTrip) =>
  t.place !== undefined && t.place !== 'owner' && t.place !== 'organizer'

/** The filters above Your trips (multi-select): each groups the places it covers. */
const FILTERS = [
  { key: 'owner', label: 'Owner', places: ['owner'] },
  { key: 'organizer', label: 'Organizer', places: ['organizer'] },
  { key: 'going', label: 'Going', places: ['going'] },
  { key: 'waiting', label: 'Waiting', places: ['pending', 'waitlist'] },
  { key: 'others', label: 'Signed up others', places: ['signed_up_others'] },
] as const satisfies readonly { key: string; label: string; places: readonly MyTripPlace[] }[]
type FilterKey = (typeof FILTERS)[number]['key']
const inFilter = (t: ListedTrip, key: FilterKey) =>
  t.place !== undefined &&
  (FILTERS.find((f) => f.key === key)!.places as readonly MyTripPlace[]).includes(t.place)

function Place({ t }: { t: ListedTrip }) {
  if (!t.place) return null
  const p = PLACES[t.place]
  // A trip you went on that's over.
  const label = t.ended && t.place === 'going' ? 'Went' : p.label
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.style}`}>{label}</span>
  )
}

function Cover({ t, className }: { t: ListedTrip; className: string }) {
  return (
    <div className={`relative overflow-hidden bg-placeholder ${className}`}>
      {t.coverUrl && <img src={t.coverUrl} alt="" className="h-full w-full object-cover" />}
    </div>
  )
}

/** Going against the limit as a bar, or plain counts when there's no limit. */
function SignupMeter({ t }: { t: ListedTrip }) {
  const pct = t.maxGuests ? Math.min(100, Math.round((t.goingCount / t.maxGuests) * 100)) : null
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-body">
        <strong className="text-ink">{t.goingCount} going</strong>
        {t.maxGuests ? ` of ${t.maxGuests}` : ''} · {t.interestedCount} pending
      </span>
      {pct !== null && (
        <span className="h-2 overflow-hidden rounded-full bg-ground">
          <span className="block h-full rounded-full bg-marigold" style={{ width: `${pct}%` }} />
        </span>
      )}
    </div>
  )
}

const SORTS = {
  soonest: {
    label: 'Trip date, soonest first',
    by: (a: ListedTrip, b: ListedTrip) => a.startDate.localeCompare(b.startDate),
  },
  latest: {
    label: 'Trip date, latest first',
    by: (a: ListedTrip, b: ListedTrip) => b.startDate.localeCompare(a.startDate),
  },
  name: {
    label: 'Name, A to Z',
    by: (a: ListedTrip, b: ListedTrip) => a.name.localeCompare(b.name),
  },
  going: { label: 'Most going', by: (a: ListedTrip, b: ListedTrip) => b.goingCount - a.goingCount },
  interested: {
    label: 'Most pending',
    by: (a: ListedTrip, b: ListedTrip) => b.interestedCount - a.interestedCount,
  },
}
type SortKey = keyof typeof SORTS

/** What the search box matches: the trip's name, place, link and who runs it. */
const haystack = (t: ListedTrip) =>
  [t.name, t.destination, t.slug, owner(t), t.place ? PLACES[t.place].label : '']
    .join(' ')
    .toLowerCase()

/**
 * The trip list Your trips and Trip admin share: a search, a sort, then one row per trip with a photo thumbnail,
 * details in the middle and the page's own buttons for that trip (`actions`) at the right.
 */
export function TripList({
  trips,
  actions,
}: {
  trips: ListedTrip[]
  actions: (trip: ListedTrip) => ReactNode
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('soonest')
  const [picked, setPicked] = useState<FilterKey[]>([])
  // Only the filters some trip falls under, and the row only when there are two kinds to choose between.
  const filters = FILTERS.filter((f) => trips.some((t) => inFilter(t, f.key)))
  const toggle = (key: FilterKey) =>
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]))
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    // Deleted trips (waiting to be erased) last, whatever the order.
    return trips
      .filter((t) => words.every((w) => haystack(t).includes(w)))
      .filter((t) => picked.length === 0 || picked.some((k) => inFilter(t, k)))
      .sort(
        (a, b) => Number(Boolean(a.eraseOn)) - Number(Boolean(b.eraseOn)) || SORTS[sort].by(a, b)
      )
  }, [trips, query, sort, picked])

  // Trips whose last day has passed go under Past trips (issue #88), in the same order.
  const current = shown.filter((t) => !t.ended)
  const past = shown.filter((t) => t.ended)
  const rows = (list: ListedTrip[]) => (
    <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-2xl bg-white shadow-card">
      {list.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-4 p-4">
          <Cover t={t} className="h-24 w-36 shrink-0 rounded-xl" />
          <div className="flex min-w-[220px] flex-1 flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-extrabold">{t.name}</span>
              <Place t={t} />
              {/* Draft or Published is the organizer's business, not a guest's. */}
              {!asGuest(t) && <Status t={t} />}
              {t.isSample && <SampleTripBadge />}
            </span>
            <span className="text-sm text-muted">
              {t.destination} · {dateRange(t.startDate, t.endDate)} · Run by {owner(t)}
            </span>
            {/* Sign-up counts are the organizer's: a trip you joined doesn't show them. */}
            {!asGuest(t) && (
              <div className="mt-1 max-w-[320px]">
                <SignupMeter t={t} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">{actions(t)}</div>
        </li>
      ))}
    </ul>
  )

  const field =
    'min-h-[48px] rounded-xl border border-rule bg-white px-4 text-[16px] text-ink focus:border-royal focus:outline-none focus:ring-2 focus:ring-royal/30'
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="relative min-w-[240px] flex-1">
          <span className="sr-only">Search trips</span>
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by trip, place, link, or the organizers"
            className={`${field} w-full pl-11`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-muted">
          Sort by
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className={field}
          >
            {Object.entries(SORTS).map(([key, s]) => (
              <option key={key} value={key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {filters.length > 1 && (
        <div role="group" aria-label="Show trips" className="-mt-2 mb-1 flex flex-wrap gap-x-2">
          {filters.map((f) => {
            const on = picked.includes(f.key)
            return (
              // A small chip, the size of the trip chips, inside a 44 px tap area.
              <button
                key={f.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(f.key)}
                className="group inline-flex min-h-[44px] items-center"
              >
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border border-royal px-2.5 py-0.5 text-xs font-semibold ${
                    on ? 'bg-royal text-white' : 'bg-white text-royal group-hover:bg-royal-pale'
                  }`}
                >
                  {f.label}
                  <span className={on ? 'text-white/80' : 'text-muted'}>
                    {trips.filter((t) => inFilter(t, f.key)).length}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
      <p className="mb-2 text-sm text-muted" aria-live="polite">
        {shown.length === trips.length
          ? `${trips.length} ${trips.length === 1 ? 'trip' : 'trips'}`
          : `${shown.length} of ${trips.length} ${trips.length === 1 ? 'trip' : 'trips'}`}
      </p>
      {shown.length > 0 ? (
        <div className="flex flex-col gap-6">
          {current.length > 0 && rows(current)}
          {past.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-xl font-extrabold">Past trips</h2>
              {rows(past)}
            </section>
          )}
        </div>
      ) : (
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
          {query ? `No trip matches “${query}”.` : 'No trip matches those filters.'}
        </p>
      )}
    </>
  )
}

/** A trip row's buttons: `main` is the filled one. */
export const rowButton = (main = false) =>
  `inline-flex min-h-[44px] items-center rounded-xl px-4 text-sm font-semibold ${
    main
      ? 'bg-royal text-white hover:bg-royal-dark'
      : 'border border-royal text-royal hover:bg-royal-pale'
  }`
