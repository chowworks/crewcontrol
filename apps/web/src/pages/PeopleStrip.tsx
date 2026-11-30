import type { TripPerson } from '@cc/types'
import { Lightbulb } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'

// One light-purple strip under Announcements (owner's pick, 2026-11-30): "Missing something? Tell us." and, for the
// trip's owners, who runs the trip with Manage People, side by side on a computer and stacked on a phone.

/** Drawn 36px tall; the ::after keeps the tap area at 44px. */
const rowButton =
  'relative inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-royal bg-white px-3 text-sm font-semibold text-royal after:absolute after:-inset-1 hover:bg-royal-pale'

/** Who runs the trip, for its owners only (never on a sample trip); null for everyone else. */
function useRunners(tripId: string): TripPerson[] | null {
  const [people, setPeople] = useState<TripPerson[] | null>(null)
  useEffect(() => {
    api.getPeople(tripId, false).then(
      (p) => setPeople(p.canManage && !p.isSample ? p.people : null),
      () => setPeople(null)
    )
  }, [tripId])
  return people
}

/** "Dana R." */
const shortName = (name: string) => {
  const [first = '', ...rest] = name.trim().split(/\s+/)
  const last = rest.at(-1)
  return last ? `${first} ${last[0]}.` : first
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

/** "Dana R. and Marcus L.", or "Dana R., Marcus L. and 2 more" past three. */
function runBy(people: TripPerson[]): string {
  const names = people.map((p) => shortName(p.name || p.email))
  if (names.length <= 1) return names[0] ?? ''
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
}

export function PeopleStrip({ tripId }: { tripId: string }) {
  const people = useRunners(tripId)
  const half = 'flex flex-1 items-center justify-between gap-3 py-2'
  return (
    <div className="flex flex-col rounded-xl bg-royal-pale px-4 sm:flex-row sm:gap-4">
      <div className={half}>
        <p className="flex items-center gap-2 text-sm text-ink">
          <Lightbulb className="h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
          Missing something? Tell us.
        </p>
        <Link to="/contact?topic=feature" className={rowButton}>
          Request a feature
        </Link>
      </div>
      {people && people.length > 0 && (
        <div className={`${half} border-t border-royal/20 sm:border-l sm:border-t-0 sm:pl-4`}>
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex shrink-0 -space-x-1.5" aria-hidden="true">
              {people.slice(0, 3).map((p) => (
                <span
                  key={p.userId}
                  className="grid h-7 w-7 place-items-center rounded-full border-2 border-royal-pale bg-royal text-[11px] font-semibold text-white"
                >
                  {initials(p.name || p.email)}
                </span>
              ))}
            </span>
            <p className="text-sm text-ink">Run by {runBy(people)}</p>
          </div>
          <Link to={`/organize/${tripId}/people`} className={rowButton}>
            Manage People
          </Link>
        </div>
      )}
    </div>
  )
}
