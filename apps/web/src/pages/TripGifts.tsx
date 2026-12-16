// Gifting a spot (issue #124, owner's decisions 2026-11-28): in Manage Guests, "Gift a spot" wraps a private link that
// holds a spot until someone claims it; each open gift is a light-purple row with Copy link and Cancel gift.
import {
  spotsTaken,
  tripStarted,
  type GiftInput,
  type GiftOccasion,
  type Guest,
  type OrganizerTrip,
  type TripGift,
} from '@cc/types'
import { Cake, Check, Gift, Lock, PartyPopper, Play, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { EmailTypoHint } from '@/components/EmailTypoHint'
import { GiftBox } from '@/components/GiftArt'
import { PaidTag } from '@/components/PaidTag'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { AskDialog } from './PaidFeaturesPage'

const filled =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-royal px-3 text-sm font-semibold text-white hover:bg-royal-dark'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-royal bg-white px-3 text-sm font-semibold text-royal hover:bg-royal-pale'
const input =
  'min-h-[44px] w-full rounded-[10px] border border-[#5B6B80] bg-white px-3.5 text-base font-normal text-ink focus:outline-none focus:ring-2 focus:ring-royal'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export const OCCASIONS: { value: GiftOccasion; label: string; icon: LucideIcon }[] = [
  { value: 'birthday', label: 'Birthday', icon: Cake },
  { value: 'celebration', label: 'Celebration', icon: PartyPopper },
  { value: 'just_because', label: 'Just because', icon: Gift },
]

/** The link to text: travel-hq.app/gift/<token>. */
export const giftUrl = (token: string) => `${window.location.origin}/gift/${token}`

/** "Gift from Simone" on a guest whose spot an organizer gave them, or null. */
export const giftFrom = (g: Guest): string | null =>
  g.adjustments.find((a) => a.kind === 'gift' && !a.removedAt)?.reason ?? null

/** Whether the trip takes gifts now: published, open for sign-ups, not started. */
export const canGift = (trip: OrganizerTrip) =>
  // Gifting covers what a guest pays, so a trip that doesn't collect payments has none (issue #153).
  trip.collectsPayments && trip.published && !trip.saveTheDate && !tripStarted(trip)

/**
 * Whether the trip has gifting, a paid feature (owner's decision, 2026-12-06): null while it loads. Without it, the
 * gift buttons show a lock and open what gifting does instead.
 */
export function useGiftsOn(tripId: string): boolean | null {
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => {
    api.getTripFeatures(tripId).then(
      (f) => setOn(f.includes('gifts')),
      () => setOn(false)
    )
  }, [tripId])
  return on
}

/** What gifting does, for an organizer whose trip doesn't have it, with the way to ask for it. */
export function GiftAd({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  if (asking) return <AskDialog feature="gifts" onClose={onClose} onSent={() => {}} />
  return (
    <Dialog title="Gift a spot" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <GiftBox className="mx-auto h-28 w-32" />
        <p className="text-lg font-bold text-ink">
          Give someone their spot, wrapped like a present.
        </p>
        <ul className="flex flex-col gap-2 text-body">
          {[
            'A private link they unwrap: the trip, your note, and nothing to pay.',
            'Birthday, celebration or just because, as a surprise or not.',
            'The crew leaves them notes they read when they open it.',
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-1 h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm">
          Gifting is a paid feature, being tried by a few organizers first.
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

/** "Gift a spot" in Manage Guests, and its dialog: a paid feature, marked as one either way. */
export function GiftButton({
  trip,
  onGive,
  error,
}: {
  trip: OrganizerTrip
  /** The trip as saved, or null when it didn't save (the reason is `error`). */
  onGive: (input: GiftInput) => Promise<OrganizerTrip | null>
  /** Why the last change didn't save. */
  error?: string | null
}) {
  const [open, setOpen] = useState(false)
  const on = useGiftsOn(trip.id)
  if (on === null) return null
  const Icon = on ? Gift : Lock
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setOpen(true)} className={`${outlined} self-start`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
        Gift a spot
      </button>
      <PaidTag locked={!on} />
      {open &&
        (on ? (
          <GiftDialog trip={trip} onGive={onGive} error={error} onClose={() => setOpen(false)} />
        ) : (
          <GiftAd onClose={() => setOpen(false)} />
        ))}
    </span>
  )
}

/**
 * "See what they'll see": a short video of a guest opening a birthday gift, from the text to the trip page. It plays
 * in the dialog it's in. The video is public/videos/gift-demo.mp4, recorded on a made-up trip.
 */
function GiftDemo() {
  const [shown, setShown] = useState(false)
  if (!shown)
    return (
      <button type="button" onClick={() => setShown(true)} className={`${outlined} self-start`}>
        <Play className="h-5 w-5" aria-hidden="true" />
        See what they’ll see
      </button>
    )
  return (
    <video
      src="/videos/gift-demo.mp4"
      poster="/videos/gift-demo-poster.jpg"
      controls
      autoPlay
      muted
      playsInline
      aria-label="A guest opens a birthday gift: the text, the wrapped gift, the trip, signing up"
      className="mx-auto aspect-[9/16] w-full max-w-[280px] rounded-xl bg-royal"
    />
  )
}

async function copy(url: string, toast: ReturnType<typeof useToast>) {
  try {
    await navigator.clipboard.writeText(url)
    toast({ text: 'Gift link copied.' })
  } catch {
    // The browser refused: the link is on screen to select.
  }
}

function GiftDialog({
  trip,
  onGive,
  error,
  onClose,
}: {
  trip: OrganizerTrip
  onGive: (input: GiftInput) => Promise<OrganizerTrip | null>
  error?: string | null
  onClose: () => void
}) {
  const toast = useToast()
  const [occasion, setOccasion] = useState<GiftOccasion>('birthday')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [surprise, setSurprise] = useState(true)
  const [notesOn, setNotesOn] = useState(true)
  const [locked, setLocked] = useState(false)
  const [email, setEmail] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [wrapped, setWrapped] = useState<TripGift | null>(null)
  const who = name.trim() || 'them'
  const full = trip.maxGuests !== null && spotsTaken(trip) >= trip.maxGuests
  const problems = {
    name: name.trim() ? null : 'Add their first name.',
    email: locked && !EMAIL.test(email.trim()) ? 'Enter their email address.' : null,
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (full || problems.name || problems.email || busy) return
    setBusy(true)
    setFailed(false)
    try {
      const before = new Set(trip.gifts.map((g) => g.id))
      const saved = await onGive({
        name: name.trim(),
        note: note.trim(),
        occasion,
        surprise,
        email: locked ? email.trim().toLowerCase() : null,
        notesOn,
      })
      if (!saved) {
        setFailed(true)
        return
      }
      const added = saved.gifts.find((g) => !before.has(g.id))
      if (added) setWrapped(added)
      else onClose()
    } finally {
      setBusy(false)
    }
  }
  if (wrapped) {
    const url = giftUrl(wrapped.token)
    return (
      <Dialog title={`${wrapped.name}’s gift is wrapped`} onClose={onClose}>
        <div className="flex flex-col gap-4">
          <GiftBox className="mx-auto h-28 w-32" />
          <p className="text-body">
            We didn’t email {wrapped.name}. Text them this link yourself.
            {wrapped.email && ` Only ${wrapped.email} can claim it.`} The preview says “You’ve
            received a Travel HQ gift” over a wrapped gift, never the trip.
          </p>
          <p className="break-all rounded-xl bg-royal-pale px-4 py-3 font-semibold text-royal">
            {url.replace(/^https?:\/\//, '')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copy(url, toast)} className={filled}>
              Copy link
            </button>
            <button type="button" onClick={onClose} className={outlined}>
              Done
            </button>
          </div>
          <GiftDemo />
        </div>
      </Dialog>
    )
  }
  const problem = (k: keyof typeof problems) =>
    tried && problems[k] ? (
      <span className="font-semibold text-[#B42318]">{problems[k]}</span>
    ) : null
  return (
    <Dialog title="Gift a spot" onClose={onClose}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {(full || failed) && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {full
              ? 'Every spot is taken. Free one up before you give a gift.'
              : (error ?? 'The gift wasn’t wrapped. Try again.')}
          </p>
        )}
        <div className="text-body">
          <p>
            You get a private link to text them. It opens a gift they unwrap, then they sign up with
            nothing to pay.
          </p>
          <ul className="mt-2 list-disc pl-6">
            <li>It holds a spot now. They’re accepted when they sign.</li>
            <li>Their share counts as money you put in.</li>
            <li>The link works once. You can cancel it any time.</li>
          </ul>
        </div>
        <GiftDemo />
        <div>
          <p id="gift-occasion" className="mb-1.5 text-sm font-semibold">
            What’s the occasion?
          </p>
          <div role="radiogroup" aria-labelledby="gift-occasion" className="grid grid-cols-3 gap-2">
            {OCCASIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={occasion === o.value}
                onClick={() => setOccasion(o.value)}
                className={`flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-xl text-sm font-semibold ${
                  occasion === o.value
                    ? 'border-2 border-royal bg-royal-pale text-royal'
                    : 'border border-rule bg-white text-ink'
                }`}
              >
                <o.icon className="h-7 w-7" aria-hidden="true" />
                {o.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-sm text-muted">Sets the wrapping and the words they see.</p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Who’s it for?
          <input
            className={input}
            value={name}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
          <span className="font-normal text-muted">Their first name goes on the gift.</span>
          {problem('name')}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Add a note for {who} to read when they open it
          <textarea
            className={`${input} py-2.5`}
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div>
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              type="checkbox"
              checked={surprise}
              onChange={(e) => setSurprise(e.target.checked)}
              className="h-5 w-5 accent-royal"
            />
            Keep it a surprise
          </label>
          <p className="pl-8 text-sm text-muted">
            They unwrap the gift to see the trip. Untick it and the link opens straight onto the
            trip. Either way, the text preview is a wrapped gift.
          </p>
        </div>
        <div>
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              type="checkbox"
              checked={notesOn}
              onChange={(e) => setNotesOn(e.target.checked)}
              className="h-5 w-5 accent-royal"
            />
            Let the crew leave notes for {who}
          </label>
          <p className="pl-8 text-sm text-muted">
            Accepted guests write them on the trip page.{' '}
            {who === 'them' ? 'They read' : `${who} reads`} them on the gift link, then on the trip
            page.
          </p>
        </div>
        <div>
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              type="checkbox"
              checked={locked}
              onChange={(e) => setLocked(e.target.checked)}
              className="h-5 w-5 accent-royal"
            />
            Only {who} can open it
          </label>
          {locked && (
            <label className="flex flex-col gap-1.5 pl-8 text-sm font-semibold">
              Their email
              <input
                type="email"
                className={input}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <span className="font-normal text-muted">
                They have to sign in with this email to claim the spot.
              </span>
              <EmailTypoHint email={email} onUse={setEmail} />
              {problem('email')}
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || full} className={`${filled} disabled:opacity-60`}>
            Wrap it up
          </button>
          <button type="button" onClick={onClose} className={outlined}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}

/** Gifts nobody has claimed yet, each holding a spot: the light-purple row Trip Control already uses. */
export function GiftRows({
  trip,
  onCancel,
}: {
  trip: OrganizerTrip
  onCancel: (gift: TripGift) => Promise<boolean>
}) {
  const toast = useToast()
  const [asking, setAsking] = useState<TripGift | null>(null)
  const open = trip.gifts.filter((g) => !g.claimedAt)
  if (open.length === 0) return null
  return (
    <ul className="flex flex-col gap-2">
      {open.map((g) => (
        <li
          key={g.id}
          className="flex flex-col gap-3 rounded-xl bg-royal-pale px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="font-semibold">
              Gift for {g.name}, from {g.giverName}
            </p>
            <p className="text-sm text-body">
              Wrapped {day(g.createdAt)}. Not claimed yet. Holds 1 spot.
              {g.email && ` Only ${g.email} can claim it.`}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => void copy(giftUrl(g.token), toast)}
              className={filled}
            >
              Copy link
            </button>
            <button type="button" onClick={() => setAsking(g)} className={outlined}>
              Cancel gift
            </button>
          </div>
        </li>
      ))}
      {asking && (
        <ConfirmDialog
          title={`Cancel ${asking.name}’s gift?`}
          confirmLabel="Cancel gift"
          onConfirm={() => {
            const g = asking
            setAsking(null)
            void onCancel(g)
          }}
          onCancel={() => setAsking(null)}
        >
          <p>
            The link stops working and the spot it held opens again. You can wrap a new one any
            time.
          </p>
        </ConfirmDialog>
      )}
    </ul>
  )
}

/**
 * A gift nobody claimed in a week (issue #124, owner's decision 2026-11-28): a row in Trip Control's Actions with its
 * two ways forward, sending the link again or cancelling it to open the spot.
 */
export function GiftActionRow({
  gift: g,
  onCancel,
}: {
  gift: TripGift
  onCancel: (gift: TripGift) => Promise<boolean>
}) {
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule py-3 first:border-t-0">
      <div className="min-w-0 flex-[1_1_200px]">
        <div className="font-semibold">Gift for {g.name}</div>
        <div className="text-sm text-body">
          {g.giverName} wrapped it {day(g.createdAt)} and nobody has claimed it yet. It still holds
          a spot. Send {g.name} the link again, or cancel it to open the spot.
        </div>
      </div>
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={() => void copy(giftUrl(g.token), toast)} className={filled}>
          Copy link
        </button>
        <button type="button" onClick={() => setAsking(true)} className={outlined}>
          Cancel gift
        </button>
      </div>
      {asking && (
        <ConfirmDialog
          title={`Cancel ${g.name}’s gift?`}
          confirmLabel="Cancel gift"
          onConfirm={() => {
            setAsking(false)
            void onCancel(g)
          }}
          onCancel={() => setAsking(false)}
        >
          <p>
            The link stops working and the spot it held opens again. You can wrap a new one any
            time.
          </p>
        </ConfirmDialog>
      )}
    </li>
  )
}
