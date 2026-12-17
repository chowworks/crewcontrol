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
 * "Some payments are paid a different way", at the bottom of the editor's payment plan (a paid feature,
 * split_payments; owner's picks, 2026-12-17). Ticked, each payment says who gets it, you or someone else like the
 * resort, and the ways to pay group under who gets them. When the trip doesn't have the feature the tick shows a lock
 * and opens what it is, unless it's ticked already: that one can still be unticked.
 */
export function SplitPaymentsTick({
  checked,
  locked,
  onChange,
}: {
  checked: boolean
  locked: boolean
  onChange: (checked: boolean) => void
}) {
  const [ad, setAd] = useState(false)
  const text = (
    <span className="flex flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="font-semibold text-ink">Some payments are paid a different way</span>
        <PaidTag locked={locked && !checked} />
      </span>
      <span className="text-sm text-muted">
        {checked
          ? 'Pick who gets each payment above, then add how to pay them below.'
          : 'Like a resort that charges the balance to each guest’s card. Off: every payment comes to you.'}
      </span>
    </span>
  )
  return (
    <div className="border-t border-rule pt-3">
      {locked && !checked ? (
        <button
          type="button"
          onClick={() => setAd(true)}
          className="flex min-h-[44px] items-start gap-3 text-left"
        >
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 border-rule bg-ground">
            <Lock className="h-3 w-3 text-muted" aria-hidden="true" />
          </span>
          {text}
        </button>
      ) : (
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-royal"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
          />
          {text}
        </label>
      )}
      {ad && <SplitPaymentsAd onClose={() => setAd(false)} />}
    </div>
  )
}

/** What an organizer sees on pressing the locked tick, as for the other paid features. */
function SplitPaymentsAd({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  if (asking) return <AskDialog feature="split_payments" onClose={onClose} onSent={() => {}} />
  return (
    <Dialog title="Some payments paid a different way" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-lg font-bold text-ink">Let the resort or host take some payments.</p>
        <ul className="flex flex-col gap-2 text-body">
          {[
            'Pick who gets each payment: the deposit to you, the balance to the resort.',
            'Add how to pay each of them, with a note for guests.',
            'Guests see who gets the payment they owe next, and you still confirm each one.',
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-1 h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm">
          Some payments paid a different way is a paid feature, being tried by a few organizers
          first.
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
