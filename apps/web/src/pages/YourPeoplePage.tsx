import {
  MAX_IMPORTED_PEOPLE,
  YOUR_PERSON_STATUSES,
  type InviteTrip,
  type YourPeopleView,
  type YourPerson,
  type YourPersonStatus,
} from '@cc/types'
import { Lock, Send, Upload, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountMenu } from '@/components/AccountMenu'
import { AdminGrid, type GridColumn } from '@/components/AdminGrid'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { Dropdown, MultiDropdown } from '@/components/Dropdown'
import { HelpButton } from '@/components/HelpButton'
import { Logo } from '@/components/Logo'
import { PaidTag } from '@/components/PaidTag'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { readPeopleList } from '@/lib/importPeople'
import { IconCircle } from './TripGuests'

const filled =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-xl border border-royal px-5 font-semibold text-royal hover:bg-royal-pale disabled:opacity-60'

const statusLabel = (s: YourPersonStatus) =>
  YOUR_PERSON_STATUSES.find((x) => x.value === s)?.label ?? s
const fullName = (p: YourPerson) => `${p.firstName} ${p.lastName}`.trim() || p.email
const monthYear = (d: string | null) =>
  d
    ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : 'No dates'
/** Their latest trip's first day, for sorting; '' when none has dates. */
const lastTrip = (p: YourPerson) =>
  p.trips.reduce((m, t) => ((t.startDate ?? '') > m ? (t.startDate ?? '') : m), '')
/** "Kendra", "Kendra and Marcus", "Kendra, Marcus and 7 others". */
function namesLine(people: YourPerson[]): string {
  const first = people.map((p) => p.firstName || p.email)
  if (first.length <= 2) return first.join(' and ')
  const rest = first.length - 2
  return `${first[0]}, ${first[1]} and ${rest} other${rest === 1 ? '' : 's'}`
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** A list too big to import here is emailed in and worked as a request (owner's decision, 2026-12-18). */
const SUPPORT = 'support@travel-hq.app'
const requestImportHref =
  `mailto:${SUPPORT}?subject=${encodeURIComponent('Import request: Your people')}` +
  `&body=${encodeURIComponent('Please add the attached list to my Your people. Each row has a name, an email and, if I have it, a phone number.')}`

/**
 * Your people (issue #183; owner's decisions, 2026-12-18): one list of everyone on the trips you own, guests and
 * Interested lists, with search, filters and Export as the admin lists have, and Invite to a trip for the people ticked.
 * A paid feature; without it the page says so. Reached from the account menu, after Your trips.
 */
export function YourPeoplePage() {
  const toast = useToast()
  const [view, setView] = useState<YourPeopleView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [trips, setTrips] = useState<string[]>([])
  const [statuses, setStatuses] = useState<YourPersonStatus[]>([])
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [inviting, setInviting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [removing, setRemoving] = useState<YourPerson | null>(null)

  useEffect(() => {
    api
      .yourPeople()
      .then(setView)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Your people could not be loaded.')
      )
  }, [])

  // Every trip anyone on the list was on, newest first, for the Trip filter.
  const tripOptions = useMemo(() => {
    const seen = new Map<string, { name: string; start: string }>()
    for (const p of view?.people ?? [])
      for (const t of p.trips) seen.set(t.tripId, { name: t.tripName, start: t.startDate ?? '' })
    return [...seen.entries()]
      .sort((a, b) => b[1].start.localeCompare(a[1].start))
      .map(([value, t]) => ({ value, label: t.name }))
  }, [view])
  const tripName = (id: string) =>
    tripOptions.find((t) => t.value === id)?.label ??
    view?.inviteTrips.find((t) => t.id === id)?.name ??
    'A trip'

  const people = view?.people ?? []
  const rows = people.filter((p) => {
    // Someone imported matches the Imported status, and with no trip filter, every status when they're on no trip.
    if (p.imported && trips.length === 0 && statuses.includes('imported')) return true
    if (p.trips.length === 0) return trips.length === 0 && statuses.length === 0
    const lines = p.trips.filter((t) => trips.length === 0 || trips.includes(t.tripId))
    return lines.some((t) => statuses.length === 0 || statuses.includes(t.status))
  })

  const columns: GridColumn<YourPerson>[] = [
    {
      key: 'name',
      label: 'Name',
      value: fullName,
      cell: (p) => (
        <span className="flex flex-col">
          <span className="font-semibold">{fullName(p)}</span>
          {p.stopped && <span className="text-xs text-muted">Stopped your invites</span>}
          {!p.stopped && p.cantEmail && (
            <span className="text-xs text-muted">Emails to them bounced</span>
          )}
        </span>
      ),
    },
    { key: 'email', label: 'Email', value: (p) => p.email },
    { key: 'phone', label: 'Phone', value: (p) => p.phone, className: 'whitespace-nowrap' },
    {
      key: 'trips',
      label: 'Trips',
      value: (p) =>
        p.trips.length === 0
          ? 'Imported'
          : p.trips.map((t) => `${t.tripName}: ${statusLabel(t.status)}`).join('; '),
      cell: (p) =>
        p.trips.length === 0 ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-muted">Imported, no trips yet</span>
            <button
              type="button"
              onClick={() => setRemoving(p)}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale"
            >
              Remove
            </button>
          </span>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {p.trips.map((t) => (
              <li key={t.tripId} className="whitespace-nowrap">
                {t.tripName} <span className="text-muted">· {statusLabel(t.status)}</span>
              </li>
            ))}
          </ul>
        ),
    },
    {
      key: 'invited',
      label: 'Invited to',
      value: (p) => p.invitedTripIds.map(tripName).join('; '),
      cell: (p) =>
        p.invitedTripIds.length === 0 ? (
          <span className="text-muted">Not yet</span>
        ) : (
          p.invitedTripIds.map(tripName).join(', ')
        ),
    },
    {
      key: 'last',
      label: 'Last trip',
      value: lastTrip,
      cell: (p) => (p.trips.length === 0 ? 'None yet' : monthYear(lastTrip(p) || null)),
      exportValue: (p) => lastTrip(p),
      className: 'whitespace-nowrap',
    },
  ]

  const tickedPeople = people.filter((p) => ticked.has(p.id) && !p.stopped && !p.cantEmail)

  async function remove(p: YourPerson) {
    setRemoving(null)
    try {
      await api.removeImported(p.email)
      toast({ text: `Removed ${fullName(p)} from your list.` })
      api.yourPeople().then(setView, () => undefined)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `${fullName(p)} couldn’t be removed. Try again.`
      )
    }
  }

  // After sending, the list is read again: who was marked invited is the server's word, not a guess.
  function invited(text: string) {
    setTicked(new Set())
    setInviting(false)
    toast({ text })
    api.yourPeople().then(setView, () => undefined)
  }

  return (
    <div className="min-h-screen pb-24">
      <HelpButton page="people" />
      <header className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-4">
        <Logo />
        <AccountMenu />
      </header>
      <main className="mx-auto flex max-w-[1120px] flex-col gap-4 px-5">
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold">Your people</h1>
          {view && <PaidTag locked={!view.has} />}
        </div>
        <p className="max-w-[62ch] text-body">
          Everyone from the trips you own, in one list. Tick the people you want and invite them to
          your next trip.
        </p>
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        {!view && !error && <p className="text-muted">Loading…</p>}
        {view && !view.has && <PeopleLocked />}
        {view?.has && (
          <section className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-card sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2.5 text-lg font-bold">
                <IconCircle icon={Users} />
                {plural(people.length, 'person', 'people')}
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                {ticked.size > 0 && (
                  <button type="button" onClick={() => setTicked(new Set())} className={outlined}>
                    Clear ticks
                  </button>
                )}
                <button type="button" onClick={() => setImporting(true)} className={outlined}>
                  <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Import people
                </button>
                {people.length > 0 && (
                  <button
                    type="button"
                    disabled={tickedPeople.length === 0}
                    onClick={() => setInviting(true)}
                    className={filled}
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Invite to a trip
                  </button>
                )}
              </div>
            </div>
            <AdminGrid
              rows={rows}
              total={people.length}
              columns={columns}
              exportName="your-people.csv"
              exportLabel="Your people"
              empty="No one yet. People who join your trips, or say they’re interested, show up here. Or tap Import people to add your own list."
              sortFirst="last"
              select={{
                selected: ticked,
                onChange: setTicked,
                label: (p) => `Tick ${fullName(p)}`,
                blocked: (p) =>
                  p.stopped
                    ? `${fullName(p)} stopped your invites, so you can’t tick them`
                    : p.cantEmail
                      ? `Emails to ${fullName(p)} bounced or were marked spam, so you can’t tick them`
                      : null,
              }}
              filter={
                <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                  <div className="flex min-w-0 flex-col gap-1 sm:w-56">
                    <span className="text-sm font-semibold">Trip</span>
                    <MultiDropdown
                      label="Trip"
                      none="All trips"
                      values={trips}
                      options={tripOptions}
                      onChange={setTrips}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 sm:w-56">
                    <span className="text-sm font-semibold">Status</span>
                    <MultiDropdown
                      label="Status"
                      none="Every status"
                      values={statuses}
                      options={YOUR_PERSON_STATUSES}
                      onChange={setStatuses}
                    />
                  </div>
                </div>
              }
            />
          </section>
        )}
      </main>
      {inviting && view && (
        <InviteDialog
          people={tickedPeople}
          trips={view.inviteTrips}
          onClose={() => setInviting(false)}
          onSent={invited}
        />
      )}
      {importing && view && (
        <ImportDialog
          people={people}
          room={view.importsLeft}
          onClose={() => setImporting(false)}
          onAdded={(text) => {
            setImporting(false)
            toast({ text })
            api.yourPeople().then(setView, () => undefined)
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${fullName(removing)}?`}
          confirmLabel="Remove"
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        >
          <p className="text-body">They come off your list. You can import them again later.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}

/** Without the paid feature: what it does, and where to ask for it. */
function PeopleLocked() {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-rule bg-white p-5 shadow-card">
      <h2 className="flex items-center gap-2.5 text-lg font-bold">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-royal-pale text-royal">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </span>
        Your people is a paid feature
      </h2>
      <p className="text-body">
        Everyone from the trips you run in one list, like who came to Aruba and Tulum, and invite
        them to your next trip in a few taps.
      </p>
      <Link to="/organize/features" className={`${outlined} self-start`}>
        See paid features
      </Link>
    </section>
  )
}

/**
 * Invite to a trip: pick one of your published trips; the people already on it, or invited to it before, are left
 * out, and the dialog says how many before anything is sent. The server checks the same and sends.
 */
function InviteDialog({
  people,
  trips,
  onClose,
  onSent,
}: {
  people: YourPerson[]
  trips: InviteTrip[]
  onClose: () => void
  onSent: (toast: string) => void
}) {
  const [tripId, setTripId] = useState(trips[0]?.id ?? '')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trip = trips.find((t) => t.id === tripId)
  const onIt = people.filter((p) => p.trips.some((t) => t.tripId === tripId))
  const before = people.filter((p) => !onIt.includes(p) && p.invitedTripIds.includes(tripId))
  const to = people.filter((p) => !onIt.includes(p) && !before.includes(p))

  async function send() {
    if (!trip) return
    setSending(true)
    setError(null)
    try {
      const r = await api.invitePeople({ tripId, emails: people.map((p) => p.id) })
      const parts = [`Invited ${plural(r.sent, 'person', 'people')} to ${trip.name}.`]
      const left = r.alreadyOn + r.alreadyInvited + r.stopped
      if (left > 0) parts.push(`${left} left out.`)
      if (r.failed > 0) parts.push(`${r.failed} couldn’t be emailed.`)
      // Nothing went: say so on the form and keep the ticks, rather than a toast.
      if (r.sent === 0 && r.failed > 0) {
        setError(`None of the invites could be emailed. Try again in a few minutes.`)
        setSending(false)
        return
      }
      onSent(parts.join(' '))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invites didn’t go. Try again.')
      setSending(false)
    }
  }

  return (
    <Dialog title="Invite to a trip" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        {trips.length === 0 ? (
          <>
            <p className="text-body">
              You have no published trip to invite them to. Publish one from Your trips, then come
              back.
            </p>
            <button type="button" onClick={onClose} className={`${outlined} self-start`}>
              Close
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="font-semibold text-ink">Trip to invite them to</span>
              <Dropdown
                label="Trip to invite them to"
                value={tripId}
                options={trips.map((t) => ({ value: t.id, label: t.name }))}
                onChange={setTripId}
              />
            </div>
            {to.length > 0 ? (
              <p className="text-body">
                {namesLine(to)} {to.length === 1 ? 'gets' : 'get'} an email from you with a link to
                the trip page. Replies come to you.
              </p>
            ) : (
              <p className="text-body">Everyone you ticked is already on it or invited to it.</p>
            )}
            {(onIt.length > 0 || before.length > 0) && (
              <ul className="list-disc space-y-1 rounded-xl bg-royal-pale py-3 pl-9 pr-4 text-[15px]">
                {onIt.length > 0 && (
                  <li>
                    {onIt.length} {onIt.length === 1 ? 'is' : 'are'} already on {trip?.name}, so
                    they’re left out.
                  </li>
                )}
                {before.length > 0 && (
                  <li>
                    {before.length} {before.length === 1 ? 'was' : 'were'} invited to it before, so
                    they’re left out.
                  </li>
                )}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sending || to.length === 0}
                onClick={() => void send()}
                className={filled}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {sending
                  ? 'Sending…'
                  : to.length === 0
                    ? 'Send invites'
                    : `Send ${plural(to.length, 'invite')}`}
              </button>
              <button type="button" onClick={onClose} className={outlined}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

/**
 * Import people (owner's decision, 2026-12-18): a small list pasted from a spreadsheet or picked as a .csv file, read
 * here, every row it can't take named before anything is added. Up to MAX_IMPORTED_PEOPLE imported in all, ever
 * (owner's decision, 2026-12-19: removing people doesn't make room); a bigger list is emailed in (Request an import).
 * The server checks the same.
 */
function ImportDialog({
  people,
  room,
  onClose,
  onAdded,
}: {
  people: YourPerson[]
  /** How many more they can import. */
  room: number
  onClose: () => void
  onAdded: (toast: string) => void
}) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const read = useMemo(() => readPeopleList(text), [text])
  const onList = new Set(people.map((p) => p.email))
  const fresh = read.people.filter((p) => !onList.has(p.email))
  const already = read.people.length - fresh.length
  const tooMany = fresh.length > room

  async function pick(file: File | undefined) {
    if (!file) return
    setText(await file.text())
  }

  async function add() {
    setSaving(true)
    setError(null)
    try {
      const r = await api.importPeople(fresh)
      const parts = [`Added ${plural(r.added, 'person', 'people')} to your list.`]
      if (already + r.alreadyOnList > 0)
        parts.push(
          `${already + r.alreadyOnList} ${already + r.alreadyOnList === 1 ? 'was' : 'were'} already on it.`
        )
      onAdded(parts.join(' '))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The list wasn’t added. Try again.')
      setSaving(false)
    }
  }

  return (
    <Dialog title="Import people" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <p className="text-body">
          Add people who haven’t been on your trips yet. Paste from a spreadsheet or pick a .csv
          file, with a name, an email and a phone number on each row. You can import{' '}
          {MAX_IMPORTED_PEOPLE} people in all, and have {room} left; removing someone doesn’t give a
          spot back.
        </p>
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold text-ink">Paste your list</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={'Name, Email, Phone\nJo Reyes, jo@example.com, 555-010-1234'}
            className="rounded-xl border border-rule px-3 py-2 font-mono text-sm"
          />
        </label>
        <label className={`${outlined} cursor-pointer self-start`}>
          <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Pick a .csv file
          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </label>
        {read.problems.length > 0 && (
          <div role="alert" className="flex flex-col gap-1 text-[15px] text-[#B42318]">
            <p className="font-semibold">
              {plural(read.problems.length, 'row')} can’t be imported. Fix{' '}
              {read.problems.length === 1 ? 'it' : 'them'} above, or import the rest.
            </p>
            <ul className="list-disc pl-5">
              {read.problems.slice(0, 5).map((p) => (
                <li key={p}>{p}</li>
              ))}
              {read.problems.length > 5 && <li>And {read.problems.length - 5} more.</li>}
            </ul>
          </div>
        )}
        {tooMany && (
          <div role="alert" className="flex flex-col gap-2 rounded-xl bg-royal-pale px-4 py-3">
            <p className="font-semibold text-ink">
              That’s {plural(fresh.length, 'new person', 'new people')}, and you have{' '}
              {room === 0 ? 'no imports' : `${room}`} left.
            </p>
            <p className="text-body">
              For a bigger list, request an import: email us the spreadsheet and we’ll add it for
              you. Our address is {SUPPORT}.
            </p>
            <a href={requestImportHref} className={`${filled} self-start`}>
              Request an import
            </a>
          </div>
        )}
        {!tooMany && read.people.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-body">
              {fresh.length > 0
                ? `Ready to add ${plural(fresh.length, 'person', 'people')}.`
                : 'Everyone on this list is already on Your people.'}
              {already > 0 &&
                fresh.length > 0 &&
                ` ${already} already on your list ${already === 1 ? 'is' : 'are'} left out.`}
              {read.repeats > 0 && ` ${plural(read.repeats, 'repeat')} of the same email left out.`}
            </p>
            {fresh.length > 0 && (
              <ul className="divide-y divide-rule rounded-xl border border-rule text-[15px]">
                {fresh.slice(0, 5).map((p) => (
                  <li key={p.email} className="flex flex-wrap gap-x-3 px-3 py-2">
                    <span className="font-semibold">
                      {`${p.firstName} ${p.lastName}`.trim() || 'No name'}
                    </span>
                    <span className="text-muted">{p.email}</span>
                    {p.phone && <span className="text-muted">{p.phone}</span>}
                  </li>
                ))}
                {fresh.length > 5 && (
                  <li className="px-3 py-2 text-muted">And {fresh.length - 5} more.</li>
                )}
              </ul>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving || tooMany || fresh.length === 0}
            onClick={() => void add()}
            className={filled}
          >
            {saving
              ? 'Adding…'
              : fresh.length > 0 && !tooMany
                ? `Add ${plural(fresh.length, 'person', 'people')}`
                : 'Add people'}
          </button>
          <button type="button" onClick={onClose} className={outlined}>
            Cancel
          </button>
        </div>
        {!tooMany && (
          <p className="text-sm text-muted">
            More people than that?{' '}
            <a href={requestImportHref} className="font-semibold text-royal underline">
              Request an import
            </a>{' '}
            by emailing us the list at {SUPPORT}.
          </p>
        )}
      </div>
    </Dialog>
  )
}
