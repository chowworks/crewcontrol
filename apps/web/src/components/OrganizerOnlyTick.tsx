import { Check, Lock } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog } from '@/components/Dialog'
import { PaidTag } from '@/components/PaidTag'
import { AskDialog } from '@/pages/PaidFeaturesPage'

const filled =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-royal bg-royal px-4 font-semibold text-white hover:bg-royal-dark'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-royal bg-white px-4 font-semibold text-royal hover:bg-royal-pale'

/**
 * A key date's "Only organizers" tick in the trip editor (issue #117, a paid feature). Ticked, the date stays off the
 * trip page and guests' join pages, and its reminder emails the trip's owners and organizers instead of guests. When
 * the trip doesn't have the feature the tick shows a lock and opens what it is, unless the date is ticked already
 * (from before the feature ended): that one can still be unticked.
 */
export function OrganizerOnlyTick({
  checked,
  locked,
  onChange,
}: {
  checked: boolean
  locked: boolean
  onChange: (checked: boolean) => void
}) {
  const [ad, setAd] = useState(false)
  const name = (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="font-semibold text-ink">Only organizers</span>
      <PaidTag locked={locked && !checked} />
    </span>
  )
  // The line saying what it does shows once ticked, so a card of dates doesn't repeat it on every row.
  const hint = checked && (
    <span className="text-sm text-muted">
      Guests don’t see it, and its reminder goes to you and the trip’s organizers.
    </span>
  )
  return (
    <div className="w-full">
      {locked && !checked ? (
        <button
          type="button"
          onClick={() => setAd(true)}
          className="flex min-h-[44px] items-center gap-3 text-left"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 border-rule bg-ground">
            <Lock className="h-3 w-3 text-muted" aria-hidden="true" />
          </span>
          <span className="flex flex-col gap-0.5">
            {name}
            {hint}
          </span>
        </button>
      ) : (
        <label
          className={`flex min-h-[44px] cursor-pointer gap-3 ${checked ? 'items-start' : 'items-center'}`}
        >
          <input
            type="checkbox"
            className={`h-5 w-5 shrink-0 accent-royal ${checked ? 'mt-0.5' : ''}`}
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span className="flex flex-col gap-0.5">
            {name}
            {hint}
          </span>
        </label>
      )}
      {ad && <OrganizerDatesAd onClose={() => setAd(false)} />}
    </div>
  )
}

/** What an organizer sees on pressing the locked tick, as the room planner's. */
function OrganizerDatesAd({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  if (asking) return <AskDialog feature="organizer_dates" onClose={onClose} onSent={() => {}} />
  return (
    <Dialog title="Organizer-only key dates" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-lg font-bold text-ink">Keep your own to-dos beside the trip’s dates.</p>
        <ul className="flex flex-col gap-2 text-body">
          {[
            'Tick “Only organizers” on a date like “Send the rooming list to the villa”.',
            'Guests never see it on the trip page or their own page.',
            'Its reminder emails you and whoever helps run the trip, not the guests.',
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-1 h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm">
          Organizer-only key dates are a paid feature, being tried by a few organizers first.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAsking(true)} className={filled}>
            Ask for early access
          </button>
          <Link to="/organize/features" className={outlined}>
            See paid features
          </Link>
        </div>
      </div>
    </Dialog>
  )
}
