import type { PublicAddOn } from '@cc/types'
import { Check, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { money, shortDate } from '@/lib/format'

/** "3 places left · Add by Mar 1", "Full", "No longer offered", for an add-on's second line. */
export function addOnStatus(a: PublicAddOn): string {
  if (a.closed) return 'No longer offered'
  if (a.left === 0) return 'Full'
  return [
    a.left !== null ? `${a.left} ${a.left === 1 ? 'place' : 'places'} left` : null,
    a.lastDay ? `Add by ${shortDate(a.lastDay)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Whether a guest can still pick it. */
export const addOnOpen = (a: PublicAddOn) => !a.closed && a.left !== 0

const outlined =
  'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-royal px-3.5 font-semibold text-royal hover:bg-royal-pale'

/**
 * The trip's add-ons as guests see them (issue #14), like Key dates: one line each with its price and what's left. With
 * `has` and `onAdd` (a signed-in guest's own page), each line says whether they have it or offers Add.
 */
export function AddOnsList({
  addOns,
  has,
  onAdd,
  footer,
}: {
  addOns: PublicAddOn[]
  has?: (id: string) => boolean
  onAdd?: (a: PublicAddOn) => void
  footer?: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="text-[26px] font-extrabold">Add-ons</h2>
      <ul className="rounded-[14px] bg-white">
        {addOns.map((a) => {
          const mine = has?.(a.id) ?? false
          const status = addOnStatus(a)
          return (
            <li
              key={a.id}
              className="flex items-center gap-4 border-b border-rule px-[18px] py-4 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{a.name}</div>
                {(mine || status) && (
                  <div className="text-sm text-muted">{mine ? 'On your balance' : status}</div>
                )}
              </div>
              <span className="shrink-0 font-semibold text-royal">{money(a.priceCents)}</span>
              {onAdd &&
                (mine ? (
                  <span className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-1 font-semibold text-royal">
                    <Check className="h-5 w-5" aria-hidden="true" />
                    Added
                  </span>
                ) : addOnOpen(a) ? (
                  <button
                    type="button"
                    className={outlined}
                    onClick={() => onAdd(a)}
                    aria-label={`Add ${a.name}`}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add
                  </button>
                ) : null)}
            </li>
          )
        })}
      </ul>
      {footer}
    </section>
  )
}
