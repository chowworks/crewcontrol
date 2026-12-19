import { type SavedItinerary } from '@cc/types'
import { CalendarDays } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AccountMenu } from '@/components/AccountMenu'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { field } from '@/components/EditorParts'
import { EmailTypoHint } from '@/components/EmailTypoHint'
import { HelpButton } from '@/components/HelpButton'
import { ItineraryView } from '@/components/ItineraryView'
import { Logo } from '@/components/Logo'
import { useToast } from '@/components/Toast'
import { rowButton } from '@/components/TripList'
import { api } from '@/lib/api'

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

const outlined =
  'inline-flex min-h-[44px] items-center rounded-xl border border-royal px-5 font-semibold text-royal hover:bg-royal-pale'
const filled =
  'inline-flex min-h-[44px] items-center rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60'

/** "Saved Dec 18", "Shared by Kendra Lane" or "Managed by Kendra Lane", and how many days. */
function itineraryLine(s: SavedItinerary): string {
  const days = `${s.days.length} day${s.days.length === 1 ? '' : 's'}`
  const when = new Date(s.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  if (!s.sharedByName) return `${days} · Saved ${when}`
  return `${days} · ${s.managed ? 'Managed' : 'Shared'} by ${s.sharedByName}`
}

/** The two ways to share (owner's decision, 2026-12-19). */
const SHARE_WAYS = [
  {
    managed: false,
    label: 'Their own copy',
    line: 'They can change it. Your later changes don’t reach them.',
  },
  {
    managed: true,
    label: 'Managed by you',
    line: 'They can’t change it, and they see your changes until you stop sharing.',
  },
]

/**
 * Your itineraries (issue #174; owner's decisions, 2026-12-18): the day-by-day plans an organizer saved from their
 * trips, and the ones other organizers shared with them. Each opens to read, shares by email as a copy, or deletes.
 * Adding one to a trip happens in the trip editor's Itinerary card.
 */
export function ItinerariesPage() {
  const toast = useToast()
  const [list, setList] = useState<SavedItinerary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<SavedItinerary | null>(null)
  const [sharing, setSharing] = useState<SavedItinerary | null>(null)
  const [deleting, setDeleting] = useState<SavedItinerary | null>(null)
  const [stopping, setStopping] = useState<SavedItinerary | null>(null)

  useEffect(() => {
    api
      .listItineraries()
      .then(setList)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Your itineraries could not be loaded.')
      )
  }, [])

  async function remove(s: SavedItinerary) {
    setDeleting(null)
    setError(null)
    try {
      await api.deleteItinerary(s.id)
      setList((l) => l?.filter((x) => x.id !== s.id) ?? null)
      toast({ text: `${s.managed ? 'Removed' : 'Deleted'} “${s.title}”.` })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not deleted.')
    }
  }

  async function ownCopy(s: SavedItinerary) {
    setError(null)
    try {
      const mine = await api.ownItineraryCopy(s.id)
      setList((l) => l?.map((x) => (x.id === s.id ? mine : x)) ?? null)
      toast({ text: `“${mine.title}” is your own copy now.` })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not copied.')
    }
  }

  async function stopSharing(s: SavedItinerary, email: string) {
    await api.stopSharingItinerary(s.id, email)
    const sharedWith = s.sharedWith.filter((e) => e !== email)
    setList((l) => l?.map((x) => (x.id === s.id ? { ...x, sharedWith } : x)) ?? null)
    setStopping(sharedWith.length > 0 ? { ...s, sharedWith } : null)
    toast({ text: `Stopped sharing “${s.title}” with ${email}.` })
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-4">
        <Logo />
        <AccountMenu />
      </header>
      <main className="mx-auto flex max-w-[1120px] flex-col px-5 pb-24">
        <h1 className="mb-2 mt-2 text-3xl font-extrabold">Your itineraries</h1>
        <p className="mb-5 max-w-[62ch] text-body">
          Day-by-day plans you saved from your trips, and ones other organizers shared with you. Add
          one to a trip from the Itinerary card in the trip editor.
        </p>
        {error && (
          <p role="alert" className="mb-4 font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        {!list && !error && <p className="text-muted">Loading…</p>}
        {list && list.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-body">
            No itineraries yet. Plan a trip&apos;s days in the trip editor, then tap Save to my
            itineraries.
          </p>
        )}
        {list && list.length > 0 && (
          <ul className="flex flex-col gap-3">
            {list.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-white p-4 shadow-card sm:p-5"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
                  <CalendarDays className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-[1_1_200px] flex-col">
                  <span className="break-words font-semibold">{s.title}</span>
                  <span className="text-sm text-muted">{itineraryLine(s)}</span>
                  {s.sharedWith.length > 0 && (
                    <span className="break-words text-sm text-muted">
                      Managed copies: {s.sharedWith.join(', ')}
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap gap-2">
                  {s.managed ? (
                    <button
                      type="button"
                      onClick={() => void ownCopy(s)}
                      className={rowButton(true)}
                    >
                      Make my own copy
                    </button>
                  ) : (
                    <button type="button" onClick={() => setSharing(s)} className={rowButton(true)}>
                      Share
                    </button>
                  )}
                  <button type="button" onClick={() => setViewing(s)} className={rowButton()}>
                    View
                  </button>
                  {s.sharedWith.length > 0 && (
                    <button type="button" onClick={() => setStopping(s)} className={rowButton()}>
                      Stop sharing
                    </button>
                  )}
                  <button type="button" onClick={() => setDeleting(s)} className={rowButton()}>
                    {s.managed ? 'Remove' : 'Delete'}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </main>
      <HelpButton page="itineraries" />
      {viewing && (
        <Dialog title={viewing.title} onClose={() => setViewing(null)} wide>
          <p className="mb-3 text-sm text-muted">
            Days show here by number. On a trip, Day 1 is the trip&apos;s first day.
            {viewing.managed &&
              ` ${viewing.sharedByName ?? 'Another organizer'} manages it, so you see their changes. Make your own copy to change it.`}
          </p>
          <ItineraryView itinerary={{ acceptedOnly: false, days: viewing.days }} startDate="" />
        </Dialog>
      )}
      {sharing && (
        <ShareDialog
          itinerary={sharing}
          onClose={() => setSharing(null)}
          onShared={(email, managed) => {
            setSharing(null)
            if (managed)
              setList(
                (l) =>
                  l?.map((x) =>
                    x.id === sharing.id && !x.sharedWith.includes(email)
                      ? { ...x, sharedWith: [...x.sharedWith, email] }
                      : x
                  ) ?? null
              )
            toast({ text: `Shared “${sharing.title}” with ${email}.` })
          }}
        />
      )}
      {stopping && (
        <StopSharingDialog
          itinerary={stopping}
          onClose={() => setStopping(null)}
          onStop={(email) => stopSharing(stopping, email)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`${deleting.managed ? 'Remove' : 'Delete'} “${deleting.title}”?`}
          confirmLabel={deleting.managed ? 'Remove' : 'Delete'}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove(deleting)}
        >
          {deleting.managed
            ? `It comes off your list. Trips you already added it to keep their copy, and ${deleting.sharedByName ?? 'whoever shared it'} keeps theirs.`
            : deleting.sharedWith.length > 0
              ? `It comes off your list, and off the lists of ${deleting.sharedWith.join(', ')}, who have a managed copy. Trips keep their copy, and so does anyone you gave their own copy.`
              : 'It comes off your list. Trips you already added it to keep their copy, and so does anyone you shared it with.'}
        </ConfirmDialog>
      )}
    </div>
  )
}

/** Shares a copy with another organizer by email (owner's decision, 2026-12-18). */
function ShareDialog({
  itinerary,
  onClose,
  onShared,
}: {
  itinerary: SavedItinerary
  onClose: () => void
  onShared: (email: string, managed: boolean) => void
}) {
  const [email, setEmail] = useState('')
  const [managed, setManaged] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const problem = EMAIL.test(email.trim()) ? null : 'Enter an email address.'
  return (
    <Dialog title={`Share “${itinerary.title}”`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setTried(true)
          if (problem) return
          setBusy(true)
          setError(null)
          try {
            await api.shareItinerary(itinerary.id, email.trim(), managed)
            onShared(email.trim().toLowerCase(), managed)
          } catch (err) {
            setError(err instanceof Error ? err.message : 'It was not shared.')
            setBusy(false)
          }
        }}
      >
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <div role="radiogroup" aria-label="How to share" className="grid gap-2 sm:grid-cols-2">
          {SHARE_WAYS.map((w) => (
            <button
              key={w.label}
              type="button"
              role="radio"
              aria-checked={managed === w.managed}
              onClick={() => setManaged(w.managed)}
              className={`flex min-h-[44px] flex-col items-start rounded-xl border-2 px-3 py-2 text-left ${
                managed === w.managed ? 'border-royal bg-royal-pale' : 'border-rule bg-white'
              }`}
            >
              <span className="font-semibold text-ink">{w.label}</span>
              <span className="text-sm text-muted">{w.line}</span>
            </button>
          ))}
        </div>
        <ul className="flex list-disc flex-col gap-1 pl-6 text-body marker:text-royal">
          <li>We email them to say you shared it.</li>
          <li>It shows up in Your itineraries when they sign in to Travel HQ with this email.</li>
          {managed && <li>To change what they see, save a trip&apos;s itinerary over this one.</li>}
        </ul>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Their email
          <input
            className={field}
            type="email"
            autoComplete="off"
            value={email}
            maxLength={254}
            placeholder="name@example.com"
            onChange={(e) => setEmail(e.target.value)}
          />
          {tried && problem && <span className="text-[#B42318]">{problem}</span>}
          <EmailTypoHint email={email} onUse={setEmail} />
        </label>
        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className={outlined}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={filled}>
            {busy ? 'Sharing…' : 'Share'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

/** The people who have a managed copy of an itinerary, each with Stop sharing (owner's decision, 2026-12-19). */
function StopSharingDialog({
  itinerary,
  onClose,
  onStop,
}: {
  itinerary: SavedItinerary
  onClose: () => void
  onStop: (email: string) => Promise<void>
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <Dialog title={`Managed copies of “${itinerary.title}”`} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <p className="text-ink">
          Stop sharing takes it off their list. Trips they already added it to keep their copy.
        </p>
        <ul className="flex flex-col gap-2">
          {itinerary.sharedWith.map((email) => (
            <li
              key={email}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-rule p-3"
            >
              <span className="min-w-0 flex-[1_1_180px] break-words font-semibold">{email}</span>
              <button
                type="button"
                disabled={busy !== null}
                className={`ml-auto ${outlined}`}
                onClick={async () => {
                  setBusy(email)
                  setError(null)
                  try {
                    await onStop(email)
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'It was not stopped.')
                  }
                  setBusy(null)
                }}
              >
                {busy === email ? 'Stopping…' : 'Stop sharing'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
