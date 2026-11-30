import { Crown, Lightbulb, Sparkles, Users } from 'lucide-react'
import type { TripPerson } from '@cc/types'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { useIsOwner } from './DeleteTrip'
import { IconCircle } from './TripGuests'

// REVIEW ONLY (design experiment ?people=a|b|c|d|e, 2026-11-30): two looks for the Manage People row, which sits right under
// the "Missing something" row. Delete this file, the parameter handling in ControlPanelPage and the losing look once
// the owner picks.

const rowButton =
  'relative inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-royal bg-white px-3 text-sm font-semibold text-royal after:absolute after:-inset-1 hover:bg-royal-pale'

/** A: both lines in one light-purple panel, a rule between them. */
export function SharedPanel({ tripId }: { tripId: string }) {
  const owner = useIsOwner(tripId)
  return (
    <div className="flex flex-col rounded-xl bg-royal-pale px-4">
      <div className="flex items-center justify-between gap-3 py-2">
        <p className="flex items-center gap-2 text-sm text-ink">
          <Lightbulb className="h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
          Missing something you need to run your trip? Tell us.
        </p>
        <Link to="/contact?topic=feature" className={rowButton}>
          Request a feature
        </Link>
      </div>
      {owner && (
        <div className="flex items-center justify-between gap-3 border-t border-royal/20 py-2">
          <p className="flex items-center gap-2 text-sm text-ink">
            <Users className="h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
            Need to add a trip organizer or fellow owner?
          </p>
          <Link to={`/organize/${tripId}/people`} className={rowButton}>
            Manage People
          </Link>
        </div>
      )}
    </div>
  )
}

/** B: a small white card like the sections below it, icon in a purple circle. */
export function PeopleCard({ tripId }: { tripId: string }) {
  if (!useIsOwner(tripId)) return null
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex items-center gap-3">
        <IconCircle icon={Users} />
        <div>
          <h2 className="text-xl font-extrabold">People</h2>
          <p className="text-body">Need to add a trip organizer or fellow owner?</p>
        </div>
      </div>
      <Link
        to={`/organize/${tripId}/people`}
        className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale sm:self-auto"
      >
        <Users className="h-4 w-4" aria-hidden="true" />
        Manage People
      </Link>
    </section>
  )
}

// REVIEW ONLY (design experiment ?paid=a|b, 2026-11-30): how a paid feature is marked. ?locked=1 shows Requested
// Guest Info as a trip without the feature sees it.
const reviewParam = (name: string) => new URLSearchParams(window.location.search).get(name)
export const reviewLocked = () => reviewParam('locked') === '1'

/** The paid-feature tag beside a feature's name, in the look under review (nothing without ?paid=). */
export function PaidTag() {
  const look = reviewParam('paid')
  if (look === 'a')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-marigold/25 px-2 py-0.5 text-xs font-semibold text-ink">
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        Paid feature
      </span>
    )
  if (look === 'b')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-royal px-2 py-0.5 text-xs font-semibold text-royal">
        <Crown className="h-3 w-3" aria-hidden="true" />
        Paid
      </span>
    )
  return null
}

/** Who runs the trip, for the owner only (null otherwise). */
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

const outlinedButton =
  'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-royal bg-white px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

/** C: no box, a line on the page background. */
export function PlainLine({ tripId }: { tripId: string }) {
  if (!useIsOwner(tripId)) return null
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <p className="flex items-center gap-2 text-sm text-ink">
        <Users className="h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
        Need to add a trip organizer or fellow owner?
      </p>
      <Link to={`/organize/${tripId}/people`} className={outlinedButton}>
        Manage People
      </Link>
    </div>
  )
}

const short = (name: string) => {
  const [first, ...rest] = name.split(' ')
  const last = rest.at(-1)
  return last ? `${first} ${last[0]}.` : first
}

/** D: a white row that shows who runs the trip, with their initials. */
export function RunByRow({ tripId }: { tripId: string }) {
  const people = useRunners(tripId)
  if (!people) return null
  const names = people.map((p) => short(p.name))
  const said = names.length <= 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-2 shadow-card">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex shrink-0 -space-x-2">
          {people.slice(0, 3).map((p) => (
            <span
              key={p.userId}
              className="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-royal text-xs font-semibold text-white"
            >
              {p.name
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </span>
          ))}
        </span>
        <p className="text-sm text-ink">
          <span className="block font-semibold">Run by {said}</span>
          <span className="block text-body">Add an organizer or fellow owner.</span>
        </p>
      </div>
      <Link to={`/organize/${tripId}/people`} className={outlinedButton}>
        Manage People
      </Link>
    </div>
  )
}

/** E: A side by side: one panel, the two asks in halves with a line between (stacked on a phone). */
export function SplitPanel({ tripId }: { tripId: string }) {
  const owner = useIsOwner(tripId)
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
      {owner && (
        <div className={`${half} border-t border-royal/20 sm:border-l sm:border-t-0 sm:pl-4`}>
          <p className="flex items-center gap-2 text-sm text-ink">
            <Users className="h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
            Add an organizer or owner?
          </p>
          <Link to={`/organize/${tripId}/people`} className={rowButton}>
            Manage People
          </Link>
        </div>
      )}
    </div>
  )
}
