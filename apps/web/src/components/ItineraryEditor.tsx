import {
  MAX_DAY_PHOTOS,
  MAX_DAY_PLANS,
  MAX_ITINERARY_DAYS,
  MAX_TRIP_PHOTOS,
  emptyDay,
  tripDayCount,
  type ItineraryDay,
  type ItineraryPlan,
  type SavedItinerary,
  type TripItinerary,
} from '@cc/types'
import { ArrowDown, ArrowUp, BookmarkPlus, Download, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { Dropdown } from '@/components/Dropdown'
import { field } from '@/components/EditorParts'
import { dayLabel } from '@/components/ItineraryView'
import { Lightbox } from '@/components/PhotoGallery'
import { PhotoList } from '@/components/PhotoList'
import { AUDIENCES } from '@/components/SectionsEditor'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { shrinkPhoto } from '@/lib/resize'

const iconButton = 'rounded-lg p-3 text-muted hover:bg-ground hover:text-ink disabled:opacity-30'
const outlined =
  'inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale disabled:opacity-60'
const filled =
  'inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60'

const EMPTY_DAY: ItineraryDay = { title: '', plans: [], photos: [] }
const dayPhotos = (days: ItineraryDay[]) => days.reduce((n, d) => n + d.photos.length, 0)

/** The days worth keeping: everything up to the last day with something on it. */
function trimmed(days: ItineraryDay[]): ItineraryDay[] {
  const out = [...days]
  while (out.length > 0 && emptyDay(out[out.length - 1])) out.pop()
  return out
}

/** "3 plans · 2 photos", or that nothing is planned. */
function dayLine(day: ItineraryDay): string {
  const bits = [
    day.plans.length > 0 && `${day.plans.length} plan${day.plans.length === 1 ? '' : 's'}`,
    day.photos.length > 0 && `${day.photos.length} photo${day.photos.length === 1 ? '' : 's'}`,
  ].filter(Boolean)
  return bits.length > 0 ? bits.join(' · ') : 'Nothing planned yet'
}

/**
 * The trip editor's Itinerary card (issue #174; owner's decisions, 2026-12-18): one row per day of the trip, each edited
 * in a dialog (a title, plans with an optional time, photos), and who sees it. Days come from the trip's dates; a day
 * past the trip's end stays here, flagged, until the organizer removes it, and guests never see it. The organizer can
 * save the itinerary to their own list, or add one from it as a copy. `otherPhotos` is every photo on the trip outside
 * the itinerary, which shares the trip's photo limit.
 */
export function ItineraryEditor({
  itinerary,
  startDate,
  endDate,
  tripName,
  otherPhotos,
  onChange,
}: {
  itinerary: TripItinerary
  startDate: string
  endDate: string
  tripName: string
  otherPhotos: number
  onChange: (itinerary: TripItinerary) => void
}) {
  const toast = useToast()
  const [editing, setEditing] = useState<number | null>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const { days } = itinerary
  const tripDays =
    startDate && endDate ? Math.min(tripDayCount(startDate, endDate), MAX_ITINERARY_DAYS) : 0
  const shown = Math.max(tripDays, days.length)
  const hasPlans = days.some((d) => !emptyDay(d))
  const photos = dayPhotos(days)

  const setDays = (next: ItineraryDay[]) => onChange({ ...itinerary, days: trimmed(next) })

  return (
    <>
      <p className="text-sm text-muted">
        A day-by-day plan on the trip page, after the key dates. Day 1 is the trip&apos;s first day.
      </p>
      {shown === 0 ? (
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
          Set the trip&apos;s dates in Trip basics, and the days show up here.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {Array.from({ length: shown }, (_, i) => {
            const day = days[i] ?? EMPTY_DAY
            const after = tripDays > 0 && i >= tripDays
            const label = tripDays > 0 ? dayLabel(startDate, i + 1) : `Day ${i + 1}`
            return (
              <li
                key={i}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-rule p-3"
              >
                <span className="flex min-w-0 flex-[1_1_160px] flex-col">
                  <span className="text-sm font-semibold text-royal">
                    {after ? `Day ${i + 1}` : label}
                  </span>
                  {day.title && <span className="truncate font-semibold">{day.title}</span>}
                  <span className="text-sm text-muted">{dayLine(day)}</span>
                  {after && (
                    <span className="text-sm font-semibold text-[#B42318]">
                      This day falls after the trip ends. Guests don&apos;t see it.
                    </span>
                  )}
                </span>
                <span className="ml-auto flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => setEditing(i)}
                    className={`mr-1 ${outlined}`}
                    aria-label={`${emptyDay(day) ? 'Plan' : 'Edit'} day ${i + 1}`}
                  >
                    {emptyDay(day) ? 'Plan' : 'Edit'}
                  </button>
                  {after && (
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={`Remove day ${i + 1}`}
                      onClick={() => setRemoving(i)}
                    >
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {hasPlans && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Who sees it</span>
          <div role="radiogroup" aria-label="Who sees it" className="grid grid-cols-2 gap-2">
            {AUDIENCES.map((a) => (
              <button
                key={a.label}
                type="button"
                role="radio"
                aria-checked={itinerary.acceptedOnly === a.acceptedOnly}
                onClick={() => onChange({ ...itinerary, acceptedOnly: a.acceptedOnly })}
                className={`flex min-h-[44px] flex-col items-start rounded-xl border-2 px-3 py-2 text-left ${
                  itinerary.acceptedOnly === a.acceptedOnly
                    ? 'border-royal bg-royal-pale'
                    : 'border-rule bg-white'
                }`}
              >
                <span className="font-semibold text-ink">{a.label}</span>
                <span className="text-sm text-muted">{a.line}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={outlined} onClick={() => setAdding(true)}>
          <Download className="h-5 w-5" aria-hidden="true" />
          Add from my itineraries
        </button>
        {hasPlans && (
          <button type="button" className={outlined} onClick={() => setSaving(true)}>
            <BookmarkPlus className="h-5 w-5" aria-hidden="true" />
            Save to my itineraries
          </button>
        )}
      </div>

      {editing !== null && (
        <DayDialog
          label={
            tripDays > 0 && editing < tripDays
              ? dayLabel(startDate, editing + 1)
              : `Day ${editing + 1}`
          }
          initial={days[editing] ?? EMPTY_DAY}
          // What this day may hold: the trip's limit less every other photo, and at most its own limit.
          photoRoom={Math.min(
            MAX_DAY_PHOTOS,
            MAX_TRIP_PHOTOS - otherPhotos - (photos - (days[editing]?.photos.length ?? 0))
          )}
          onClose={() => setEditing(null)}
          onSave={(day) => {
            const next = Array.from({ length: Math.max(days.length, editing + 1) }, (_, j) =>
              j === editing ? day : (days[j] ?? EMPTY_DAY)
            )
            setDays(next)
            setEditing(null)
          }}
        />
      )}
      {removing !== null && (
        <ConfirmDialog
          title={`Remove day ${removing + 1}?`}
          confirmLabel="Remove day"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setDays(days.filter((_, j) => j !== removing))
            setRemoving(null)
          }}
        >
          Its plans and photos come off the itinerary when you save. The days after it move up one.
        </ConfirmDialog>
      )}
      {saving && (
        <SaveDialog
          days={trimmed(days)}
          suggested={tripName.trim() ? `${tripName.trim()} itinerary` : ''}
          onClose={() => setSaving(false)}
          onSaved={(saved, updated) => {
            setSaving(false)
            toast({
              text: updated
                ? `Updated “${saved.title}” in Your itineraries.`
                : `Saved “${saved.title}” to Your itineraries.`,
              action: { label: 'Open', to: '/organize/itineraries' },
            })
          }}
        />
      )}
      {adding && (
        <AddDialog
          replacing={hasPlans}
          photoRoom={MAX_TRIP_PHOTOS - otherPhotos}
          onClose={() => setAdding(false)}
          onAdd={(saved) => {
            // A copy (owner's decision, 2026-12-18): later changes to the saved one leave this trip as it is.
            onChange({ ...itinerary, days: saved.days.slice(0, MAX_ITINERARY_DAYS) })
            setAdding(false)
            toast({ text: `Added “${saved.title}” to this trip.` })
          }}
        />
      )}
    </>
  )
}

function DayDialog({
  label,
  initial,
  photoRoom,
  onClose,
  onSave,
}: {
  label: string
  initial: ItineraryDay
  photoRoom: number
  onClose: () => void
  onSave: (day: ItineraryDay) => void
}) {
  // A new day starts with one empty plan to fill in.
  const [draft, setDraft] = useState<ItineraryDay>(
    initial.plans.length > 0 ? initial : { ...initial, plans: [{ time: '', text: '' }] }
  )
  const [tried, setTried] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  // Uploads stop once the dialog is gone, so a cancelled day doesn't keep sending photos.
  const open = useRef(true)
  useEffect(
    () => () => {
      open.current = false
    },
    []
  )
  const set = (patch: Partial<ItineraryDay>) => setDraft((d) => ({ ...d, ...patch }))
  const setPlan = (i: number, patch: Partial<ItineraryPlan>) =>
    set({ plans: draft.plans.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const movePlan = (from: number, to: number) => {
    const plans = [...draft.plans]
    const [item] = plans.splice(from, 1)
    plans.splice(to, 0, item)
    set({ plans })
  }
  // Rows left fully blank are dropped on save; a time with nothing beside it needs its line.
  const kept = draft.plans
    .map((p) => ({ time: p.time.trim(), text: p.text.trim() }))
    .filter((p) => p.time || p.text)
  const missing = (p: ItineraryPlan) => !!p.time.trim() && !p.text.trim()
  const changed =
    uploading ||
    JSON.stringify({ ...draft, plans: kept }) !==
      JSON.stringify({ ...initial, plans: initial.plans })
  const close = () => (changed ? setLeaving(true) : onClose())
  const left = photoRoom - draft.photos.length

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    const picked = Array.from(files).slice(0, Math.max(0, left))
    setUploading(true)
    setError(null)
    try {
      for (const file of picked) {
        if (!open.current) return
        const blob = await shrinkPhoto(file)
        if (!open.current) return
        const { url } = await api.uploadPhoto(blob, file.name.replace(/\.\w+$/, '') + '.jpg')
        if (!open.current) return
        setDraft((d) => ({ ...d, photos: [...d.photos, { url, caption: '' }] }))
      }
      if (files.length > picked.length)
        setError(
          photoRoom < MAX_DAY_PHOTOS
            ? `The trip has room for ${MAX_TRIP_PHOTOS} photos in all. Extra ones were skipped.`
            : `A day can have ${MAX_DAY_PHOTOS} photos. Extra ones were skipped.`
        )
    } catch (err) {
      if (open.current) setError(err instanceof Error ? err.message : 'A photo failed to upload.')
    } finally {
      if (open.current) setUploading(false)
    }
  }

  return (
    <Dialog title={label} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          if (uploading || draft.plans.some(missing)) return
          onSave({ title: draft.title.trim(), plans: kept, photos: draft.photos })
        }}
      >
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          <span>
            Title <span className="font-normal text-muted">(optional)</span>
          </span>
          <input
            className={field}
            value={draft.title}
            maxLength={60}
            placeholder="For example: Arrival day"
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold">Plans</legend>
          {draft.plans.map((p, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
                <input
                  className={field}
                  aria-label={`Time of plan ${i + 1}`}
                  value={p.time}
                  maxLength={20}
                  placeholder="7 PM"
                  onChange={(e) => setPlan(i, { time: e.target.value })}
                />
                <input
                  className={field}
                  aria-label={`Plan ${i + 1}`}
                  value={p.text}
                  maxLength={200}
                  placeholder="Welcome dinner at the villa"
                  onChange={(e) => setPlan(i, { text: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#B42318]">
                  {(tried || p.text !== '') && missing(p) ? 'Add what’s happening.' : ''}
                </span>
                <span className="flex shrink-0">
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Move plan ${i + 1} up`}
                    disabled={i === 0}
                    onClick={() => movePlan(i, i - 1)}
                  >
                    <ArrowUp className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Move plan ${i + 1} down`}
                    disabled={i === draft.plans.length - 1}
                    onClick={() => movePlan(i, i + 1)}
                  >
                    <ArrowDown className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Remove plan ${i + 1}`}
                    onClick={() => set({ plans: draft.plans.filter((_, j) => j !== i) })}
                  >
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                </span>
              </div>
            </div>
          ))}
          {draft.plans.length < MAX_DAY_PLANS && (
            <button
              type="button"
              onClick={() => set({ plans: [...draft.plans, { time: '', text: '' }] })}
              className={`w-fit ${outlined}`}
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              Add plan
            </button>
          )}
          <span className="text-sm text-muted">
            The time is optional and written your way: 7 PM, Morning, After brunch. **Bold** works
            in a plan.
          </span>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">
            Photos{' '}
            <span className="font-normal text-muted">(optional, up to {MAX_DAY_PHOTOS})</span>
          </span>
          <PhotoList
            photos={draft.photos}
            onChange={(photos) => set({ photos })}
            onOpen={setViewing}
          />
          {left > 0 && (
            <label className="inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-2 rounded-xl border border-royal px-4 font-semibold text-royal focus-within:ring-2 focus-within:ring-royal">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
              {uploading ? 'Uploading…' : 'Add photos'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  void addPhotos(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          )}
          {viewing !== null && draft.photos[viewing] && (
            <Lightbox
              photos={draft.photos}
              index={viewing}
              onIndex={setViewing}
              onClose={() => setViewing(null)}
            />
          )}
          {left <= 0 && draft.photos.length < MAX_DAY_PHOTOS && (
            <span className="text-sm text-muted">
              The trip has {MAX_TRIP_PHOTOS} photos, your sections&apos; and itinerary&apos;s
              included. Remove one to add more.
            </span>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button type="button" onClick={close} className={outlined}>
            Cancel
          </button>
          <button type="submit" disabled={uploading} className={filled}>
            Save day
          </button>
        </div>
      </form>
      {leaving && (
        <ConfirmDialog
          title="Discard your changes?"
          confirmLabel="Discard"
          onCancel={() => setLeaving(false)}
          onConfirm={onClose}
        >
          The day stays as it was.
        </ConfirmDialog>
      )}
    </Dialog>
  )
}

/**
 * Saves the trip's itinerary to the organizer's own list, under a name they choose: as a new one, or in place of one
 * they saved before (owner's decision, 2026-12-19), which is how managed copies they shared get their changes.
 */
function SaveDialog({
  days,
  suggested,
  onClose,
  onSaved,
}: {
  days: ItineraryDay[]
  suggested: string
  onClose: () => void
  onSaved: (saved: SavedItinerary, updated: boolean) => void
}) {
  const [title, setTitle] = useState(suggested.slice(0, 80))
  const [mine, setMine] = useState<SavedItinerary[]>([])
  const [replacing, setReplacing] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    // Only ones they saved: a managed copy belongs to whoever shared it. Without a list, it simply saves a new one.
    api.listItineraries().then(
      (list) => setMine(list.filter((s) => !s.managed)),
      () => setMine([])
    )
  }, [])
  const target = mine.find((s) => s.id === replacing) ?? null
  const problem = title.trim() ? null : 'Give it a name.'
  async function save() {
    setBusy(true)
    setError(null)
    try {
      const input = { title: title.trim(), days }
      onSaved(
        target ? await api.updateItinerary(target.id, input) : await api.saveItinerary(input),
        Boolean(target)
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It could not be saved.')
      setBusy(false)
    }
  }
  return (
    <Dialog title="Save to my itineraries" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          if (problem) return
          if (target) setConfirming(true)
          else void save()
        }}
      >
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <p className="text-ink">
          A copy of these {days.length} day{days.length === 1 ? '' : 's'} goes to Your itineraries,
          so you can add it to another trip or share it with another organizer. Changing it later on
          this trip won&apos;t change the saved one.
        </p>
        {mine.length > 0 && (
          <div role="radiogroup" aria-label="Save as" className="grid grid-cols-2 gap-2">
            {[
              { value: false, label: 'A new one', line: 'Add it to your list' },
              { value: true, label: 'Replace one', line: 'Update one you saved' },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={Boolean(replacing) === o.value}
                onClick={() => {
                  const next = o.value ? mine[0] : null
                  setReplacing(next?.id ?? null)
                  setTitle(next ? next.title : suggested.slice(0, 80))
                }}
                className={`flex min-h-[44px] flex-col items-start rounded-xl border-2 px-3 py-2 text-left ${
                  Boolean(replacing) === o.value
                    ? 'border-royal bg-royal-pale'
                    : 'border-rule bg-white'
                }`}
              >
                <span className="font-semibold text-ink">{o.label}</span>
                <span className="text-sm text-muted">{o.line}</span>
              </button>
            ))}
          </div>
        )}
        {target && (
          <div className="flex flex-col gap-1.5 text-sm font-semibold">
            Which one
            <Dropdown
              label="Which one"
              value={target.id}
              options={mine.map((s) => ({ value: s.id, label: s.title }))}
              onChange={(id) => {
                setReplacing(id)
                setTitle(mine.find((s) => s.id === id)?.title ?? title)
              }}
            />
          </div>
        )}
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Name
          <input
            className={field}
            value={title}
            maxLength={80}
            placeholder="For example: Tulum, 5 days"
            onChange={(e) => setTitle(e.target.value)}
          />
          {tried && problem && <span className="text-[#B42318]">{problem}</span>}
        </label>
        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className={outlined}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={filled}>
            {busy ? 'Saving…' : target ? 'Replace' : 'Save'}
          </button>
        </div>
      </form>
      {confirming && target && (
        <ConfirmDialog
          title={`Replace “${target.title}”?`}
          confirmLabel="Replace"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            void save()
          }}
        >
          Its {target.days.length} day{target.days.length === 1 ? '' : 's'} are swapped for this
          trip&apos;s {days.length}.
          {target.sharedWith.length > 0 &&
            ` ${target.sharedWith.join(', ')} ${target.sharedWith.length === 1 ? 'sees' : 'see'} the change in their managed copy.`}{' '}
          Trips you already added it to keep their copy.
        </ConfirmDialog>
      )}
    </Dialog>
  )
}

/** Picks one of the organizer's saved itineraries to copy onto this trip. */
function AddDialog({
  replacing,
  photoRoom,
  onClose,
  onAdd,
}: {
  replacing: boolean
  photoRoom: number
  onClose: () => void
  onAdd: (saved: SavedItinerary) => void
}) {
  const [list, setList] = useState<SavedItinerary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<SavedItinerary | null>(null)
  useEffect(() => {
    api.listItineraries().then(setList, (err: unknown) => {
      setError(err instanceof Error ? err.message : 'Your itineraries could not be loaded.')
      setList([])
    })
  }, [])
  const pick = (saved: SavedItinerary) => {
    const photos = dayPhotos(saved.days)
    if (photos > photoRoom) {
      setError(
        `“${saved.title}” has ${photos} photos, and this trip has room for ${Math.max(0, photoRoom)} more. Remove some of the trip’s photos first.`
      )
      return
    }
    if (replacing) setConfirming(saved)
    else onAdd(saved)
  }
  return (
    <Dialog title="Add from my itineraries" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        {list === null ? (
          <p className="text-muted">Loading…</p>
        ) : list.length === 0 ? (
          <p className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
            You haven&apos;t saved any itineraries yet. Plan this trip&apos;s days, then tap Save to
            my itineraries. Another organizer can also share one with you.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {list.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-rule p-3"
              >
                <span className="flex min-w-0 flex-[1_1_180px] flex-col">
                  <span className="truncate font-semibold">{s.title}</span>
                  <span className="text-sm text-muted">
                    {s.days.length} day{s.days.length === 1 ? '' : 's'}
                    {s.sharedByName &&
                      ` · ${s.managed ? 'Managed' : 'Shared'} by ${s.sharedByName}`}
                  </span>
                </span>
                <button type="button" className={`ml-auto ${filled}`} onClick={() => pick(s)}>
                  Add to this trip
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">
          The trip gets its own copy: changing the saved one later won&apos;t change this trip.
        </p>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Replace this trip’s itinerary?"
          confirmLabel="Replace"
          onCancel={() => setConfirming(null)}
          onConfirm={() => onAdd(confirming)}
        >
          The days you planned here are swapped for “{confirming.title}” when you save the trip.
        </ConfirmDialog>
      )}
    </Dialog>
  )
}
