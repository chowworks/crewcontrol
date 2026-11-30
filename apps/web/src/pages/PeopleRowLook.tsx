import { Lightbulb, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useIsOwner } from './DeleteTrip'
import { IconCircle } from './TripGuests'

// REVIEW ONLY (design experiment ?people=a|b, 2026-11-30): two looks for the Manage People row, which sits right under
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
