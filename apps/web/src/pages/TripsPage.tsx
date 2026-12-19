import { Copy, CopyPlus, MoreHorizontal, Pencil, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountMenu } from '@/components/AccountMenu'
import { Logo } from '@/components/Logo'
import { ReferCard } from '@/components/ReferDialog'
import { useToast } from '@/components/Toast'
import { asGuest, rowButton, TripList } from '@/components/TripList'
import { api, type ListedTrip } from '@/lib/api'
import { useLimitedPreview } from '@/lib/preview'
import { CopyTripDialog } from '@/pages/CopyTrip'

export function TripsPage() {
  const [trips, setTrips] = useState<ListedTrip[] | null>(null)
  // What needs you on the trips you joined: the account menu's "Pay for…" counts, by the join page they open.
  const [guestCounts, setGuestCounts] = useState<Map<string, number>>(new Map())
  const [error, setError] = useState<string | null>(null)
  // Copy a trip as a new draft (issue #177): its owners, when they may start trips.
  const [canCopy, setCanCopy] = useState(false)
  const [copying, setCopying] = useState<ListedTrip | null>(null)

  const toast = useToast()
  const preview = useLimitedPreview()

  useEffect(() => {
    const load = () =>
      api
        .listTrips()
        .then(setTrips)
        .catch((err) =>
          setError(
            err instanceof Error ? err.message : 'Trips could not be loaded. Is the API running?'
          )
        )
    load()
    api
      .myActions()
      .then((a) =>
        setGuestCounts(
          new Map(a.items.filter((i) => i.as === 'guest').map((i) => [i.href, i.count]))
        )
      )
      .catch(() => {})
    api
      .canStartTrips()
      .then((r) => setCanCopy(r.allowed))
      .catch(() => {})
    // A trip deleted and then put back with the toast's Undo.
    window.addEventListener('cc:trips-changed', load)
    return () => window.removeEventListener('cc:trips-changed', load)
  }, [])

  async function restore(t: ListedTrip) {
    setError(null)
    try {
      await api.restoreTrip(t.id)
      setTrips(await api.listTrips())
      toast({ text: `Restored ${t.name}. Publish it again when you’re ready.` })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The trip was not restored.')
    }
  }

  // Copies the trip page's link, to paste into the crew's text thread.
  async function share(t: ListedTrip) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/t/${t.slug}`)
      toast({ text: `Link to ${t.name} copied.` })
    } catch {
      // Some browsers refuse the clipboard; the Guest page button opens the link to copy by hand.
    }
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-4">
        <Logo />
        <div className="flex items-center gap-3">
          <Link
            to="/organize/new"
            aria-label="New trip"
            className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-royal px-3.5 font-semibold text-white hover:bg-royal-dark sm:gap-2 sm:px-4"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            {/* "New" on a phone, so the header fits on one line beside the logo and the account menu. */}
            {/* One flex item, so the button's gap sits only after the icon, not again before "trip". */}
            <span>
              New<span className="hidden sm:inline">&nbsp;trip</span>
            </span>
          </Link>
          <AccountMenu />
        </div>
      </header>
      <main className="mx-auto flex max-w-[1120px] flex-col px-5 pb-8">
        <h1 className="mb-5 mt-2 text-3xl font-extrabold">Your trips</h1>
        {error && <p className="rounded-xl bg-white p-4 text-body">{error}</p>}
        {trips && trips.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-body">
            No trips yet. Start one with New trip.
          </p>
        )}
        {trips && trips.length > 0 && (
          <TripList
            trips={trips}
            actions={(t) =>
              asGuest(t) ? (
                // A trip you joined: your join page, with what's due on it.
                <Link to={`/t/${t.slug}/join`} className={`${rowButton(true)} gap-2`}>
                  Your trip
                  <Count n={guestCounts.get(`/t/${t.slug}/join`)} />
                </Link>
              ) : t.eraseOn ? (
                // Deleted: hidden from everyone until it's erased; its owner can put it back.
                <button type="button" onClick={() => restore(t)} className={rowButton(true)}>
                  Restore
                </button>
              ) : (
                <>
                  <Link to={`/organize/${t.id}/control`} className={`${rowButton(true)} gap-2`}>
                    Control panel
                    {/* What needs you on this trip, as its Actions counts it. */}
                    <Count n={t.actionCount} />
                  </Link>
                  {t.published && (
                    <Link to={`/t/${t.slug}`} className={rowButton()}>
                      Guest page
                    </Link>
                  )}
                  {t.published && (
                    <button
                      type="button"
                      onClick={() => share(t)}
                      aria-label={`Copy link to ${t.name}`}
                      title="Copy link"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-royal text-royal hover:bg-royal-pale"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <TripMenu
                    trip={t}
                    onCopy={canCopy && t.place === 'owner' ? () => setCopying(t) : null}
                  />
                </>
              )
            }
          />
        )}
        {/* Referrals are for people who run a trip here, while Travel HQ is a limited preview (issue #39). */}
        {preview && trips?.some((t) => !t.eraseOn) && <ReferCard />}
        {copying && <CopyTripDialog trip={copying} onClose={() => setCopying(null)} />}
      </main>
    </div>
  )
}

/**
 * A row's less-used actions behind More (owner's decision, 2026-12-19, to keep the rows from getting busy): Edit trip,
 * and Copy trip for its owners (issue #177). Placed on the page itself, since the list clips what overflows a row.
 */
function TripMenu({ trip, onCopy }: { trip: ListedTrip; onCopy: (() => void) | null }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const WIDTH = 200

  useEffect(() => {
    if (!at) return
    const close = () => setAt(null)
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close()
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    menu.current?.querySelector<HTMLElement>('a, button')?.focus()
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [at])

  function toggle() {
    if (at) return setAt(null)
    const r = button.current!.getBoundingClientRect()
    // Under the button, lined up with its right edge, and never past the screen's edges.
    const left = Math.max(8, Math.min(r.right - WIDTH, window.innerWidth - WIDTH - 8))
    setAt({ top: r.bottom + 8, left })
  }

  const item =
    'flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[15px] font-semibold text-ink hover:bg-ground'
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-expanded={Boolean(at)}
        aria-haspopup="menu"
        aria-label={`More for ${trip.name}`}
        onClick={toggle}
        className={`${rowButton()} gap-1.5 ${at ? 'bg-royal-pale' : ''}`}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        More
      </button>
      {at && (
        <div
          ref={menu}
          role="menu"
          style={{ top: at.top, left: at.left, width: WIDTH }}
          className="fixed z-30 rounded-2xl border border-rule bg-white p-2 shadow-[0_16px_40px_rgba(15,28,46,0.14)]"
        >
          <Link role="menuitem" to={`/organize/${trip.id}`} className={item}>
            <Pencil className="h-4 w-4 text-royal" aria-hidden="true" />
            Edit trip
          </Link>
          {onCopy && (
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setAt(null)
                onCopy()
              }}
              className={item}
            >
              <CopyPlus className="h-4 w-4 text-royal" aria-hidden="true" />
              Copy trip
            </button>
          )}
        </div>
      )}
    </>
  )
}

/** The red count on a row's main button: what needs you on that trip. */
function Count({ n }: { n: number | undefined }) {
  if (!n) return null
  return (
    <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#B42318] px-1.5 text-sm font-bold text-white">
      {n}
      <span className="sr-only"> to do</span>
    </span>
  )
}
