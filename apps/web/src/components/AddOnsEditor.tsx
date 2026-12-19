import type { TripAddOn } from '@cc/types'
import { MAX_ADD_ONS } from '@cc/types'
import { Check, Lock, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog } from '@/components/Dialog'
import { Card, Money, field } from '@/components/EditorParts'
import { PaidTag } from '@/components/PaidTag'
import { AskDialog } from '@/pages/PaidFeaturesPage'

const filled =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-royal bg-royal px-4 font-semibold text-white hover:bg-royal-dark'
const outlined =
  'inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale'
const iconButton =
  'grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-ground hover:text-ink'
const problemText = 'text-sm font-semibold text-[#B42318]'

/** What's wrong with an add-on the screen can see before saving: a name and a price above $0. */
export function addOnProblem(a: TripAddOn): { name?: string; price?: string } | null {
  const out: { name?: string; price?: string } = {}
  if (!a.name.trim()) out.name = 'Give it a name, like “Boat day”.'
  if (!(a.priceCents > 0)) out.price = 'Add its price.'
  return out.name || out.price ? out : null
}

/** "85" for 8500, "85.50" for 8550, "" for 0. */
const dollars = (cents: number) =>
  cents > 0 ? (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100)) : ''
const centsOf = (text: string) => {
  const n = Number.parseFloat(text.replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

/**
 * The editor's Add-ons card in the Pricing step (issue #14, a paid feature): extras guests pick for a price, like a
 * boat day or an airport transfer, each with an optional limit and last day. Each one a guest picks goes on their
 * balance. Without the feature the card shows what it is behind a lock; a trip that lost it can still remove them.
 */
export function AddOnsCard({
  addOns,
  onChange,
  locked,
  showProblems,
}: {
  addOns: TripAddOn[]
  onChange: (addOns: TripAddOn[]) => void
  locked: boolean
  /** Saving was tried: problems show beside their fields. */
  showProblems: boolean
}) {
  const [ad, setAd] = useState(false)
  const change = (i: number, patch: Partial<TripAddOn>) =>
    onChange(addOns.map((a, j) => (j === i ? { ...a, ...patch } : a)))
  return (
    <Card title="Add-ons" tag={<PaidTag locked={locked} />}>
      <p className="-mt-2 text-body">
        Extras guests can pick for their own price, like a boat day or an airport transfer. Each one
        a guest picks goes on their balance, with their last payment.
      </p>
      {addOns.map((a, i) => (
        <AddOnRow
          key={a.id}
          addOn={a}
          locked={locked}
          problem={showProblems ? addOnProblem(a) : null}
          onChange={(patch) => change(i, patch)}
          onRemove={() => onChange(addOns.filter((_, j) => j !== i))}
        />
      ))}
      {locked ? (
        <button type="button" onClick={() => setAd(true)} className={outlined}>
          <Lock className="h-4 w-4" aria-hidden="true" />
          Add an add-on
        </button>
      ) : (
        addOns.length < MAX_ADD_ONS && (
          <button
            type="button"
            className={outlined}
            onClick={() =>
              onChange([
                ...addOns,
                { id: crypto.randomUUID(), name: '', priceCents: 0, limit: null, lastDay: null },
              ])
            }
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            Add an add-on
          </button>
        )
      )}
      {addOns.length > 0 && (
        <p className="text-sm text-muted">
          Guests see them on the trip page and pick them when they sign, or later on their own page.
          A change here doesn’t change what guests already picked.
        </p>
      )}
      {ad && <AddOnsAd onClose={() => setAd(false)} />}
    </Card>
  )
}

function AddOnRow({
  addOn,
  locked,
  problem,
  onChange,
  onRemove,
}: {
  addOn: TripAddOn
  locked: boolean
  problem: { name?: string; price?: string } | null
  onChange: (patch: Partial<TripAddOn>) => void
  onRemove: () => void
}) {
  // The price as typed, so "85." and "85.5" stay while typing.
  const [price, setPrice] = useState(dollars(addOn.priceCents))
  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-4">
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_160px]">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Name
            <input
              className={field}
              value={addOn.name}
              disabled={locked}
              maxLength={60}
              placeholder="Boat day"
              aria-invalid={Boolean(problem?.name)}
              onChange={(e) => onChange({ name: e.target.value })}
            />
            {problem?.name && <span className={problemText}>{problem.name}</span>}
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Price per guest
            <Money
              value={price}
              placeholder="85"
              disabled={locked}
              invalid={Boolean(problem?.price)}
              onChange={(v) => {
                if (locked) return
                setPrice(v)
                onChange({ priceCents: centsOf(v) })
              }}
            />
            {problem?.price && <span className={problemText}>{problem.price}</span>}
          </label>
        </div>
        <button
          type="button"
          className={`${iconButton} mt-7`}
          aria-label={`Remove ${addOn.name || 'add-on'}`}
          onClick={onRemove}
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="grid gap-3 sm:mr-[52px] sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          <span>
            Places
            <span className="block font-normal text-muted">Leave empty for no limit</span>
          </span>
          <input
            className={field}
            inputMode="numeric"
            disabled={locked}
            placeholder="No limit"
            value={addOn.limit ?? ''}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value.replace(/\D/g, ''), 10)
              onChange({ limit: Number.isFinite(n) && n > 0 ? Math.min(n, 500) : null })
            }}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          <span>
            Last day to add it
            <span className="block font-normal text-muted">Empty: until the trip ends</span>
          </span>
          <input
            type="date"
            className={field}
            disabled={locked}
            value={addOn.lastDay ?? ''}
            onChange={(e) => onChange({ lastDay: e.target.value || null })}
          />
        </label>
      </div>
    </div>
  )
}

/** What an organizer sees on pressing the locked button, as for the other paid features. */
function AddOnsAd({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  if (asking) return <AskDialog feature="add_ons" onClose={onClose} onSent={() => {}} />
  return (
    <Dialog title="Add-ons" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-lg font-bold text-ink">Offer extras with their own price.</p>
        <ul className="flex flex-col gap-2 text-body">
          {[
            'List extras like a $85 boat day or a $45 airport transfer, with a limit if places are few.',
            'Guests pick them when they sign, or later on their own trip page.',
            'Each one goes on the guest’s balance, and you get an email when someone adds one.',
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-1 h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm">
          Add-ons are a paid feature, being tried by a few organizers first.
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
