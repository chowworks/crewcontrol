import {
  DEFAULT_TRIP_OPTIONS,
  HIGHLIGHT_ICONS,
  JOIN_CLOSE_REMINDER_DAYS,
  closingTime,
  closingZone,
  joiningClosed,
  KEY_DATE_IDEAS,
  MAX_TRIP_PHOTOS,
  PAYMENT_METHOD_KINDS,
  giftShortName,
  paymentMethodName,
  splitsWaysToPay,
  paymentPlan,
  roomPrice,
  ROOMS_PRICED_APART,
  roomsPricedApart,
  type AgreementPreview,
  type Guest,
  type HighlightIcon,
  type OrganizerTrip,
  type PaymentMethod,
  type PaymentMethodKind,
  type PublicTrip,
  type TripInput,
  type TripOptions,
  type TripGift,
  type TripReceipts,
  type TripRoom,
  type HelpPage,
  EMPTY_ITINERARY,
  itineraryForGuests,
} from '@cc/types'
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Copy,
  Eye,
  Gauge,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useUser } from '@clerk/clerk-react'
import { AccountMenu } from '@/components/AccountMenu'
import { PhotoList } from '@/components/PhotoList'
import { AdminViewNote, useAdminFallback, useAdminView } from '@/components/AdminView'
import { Dialog } from '@/components/Dialog'
import { Lightbox } from '@/components/PhotoGallery'
import { HelpButton } from '@/components/HelpButton'
import { PlannerEntry } from './RoomPlannerPage'
import { GoingQuestion } from './OrganizerGoing'
import { Dropdown, REMIND_OPTIONS } from '@/components/Dropdown'
import { OrganizerOnlyTick } from '@/components/OrganizerOnlyTick'
import { SplitPaymentsTick } from '@/components/SplitPaymentsTick'
import { AddOnsCard, addOnProblem } from '@/components/AddOnsEditor'
import {
  HighlightIcon as HighlightIconMark,
  HIGHLIGHT_ICON_LABELS,
} from '@/components/HighlightIcon'
import { PaymentMethodIcon } from '@/components/PaymentMethodIcon'
import { Logo } from '@/components/Logo'
import { useToast } from '@/components/Toast'
import { PaymentPlanCard, sharesProblem } from '@/components/PaymentPlanCard'
import { RoomsEditor, roomProblem } from '@/components/RoomsEditor'
import { SectionsEditor } from '@/components/SectionsEditor'
import { ItineraryEditor } from '@/components/ItineraryEditor'
import { FormattingHint } from '@/components/RichText'
import { COST_SPLIT_LABELS, PricingStep } from '@/components/TripPricing'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { TripView } from '@/components/TripView'
import { api } from '@/lib/api'
import { money } from '@/lib/format'
import { shrinkPhoto } from '@/lib/resize'
import { deviceTimeZone, timeZoneOptions } from '@/lib/timeZones'
import { defaultSignupNote, waitlisting } from '@/lib/signups'
import { StepsFrame } from './EditTripSteps'
import { JOIN_MODES, JOIN_MODES_NO_PAYMENTS, REFUND_POLICIES } from '../lib/tripChoices'
import { finishedSteps, finishStep, readinessOf } from '../lib/readiness'
import { PublishPanel } from './Readiness'
import { ReceiptsAddressCard } from './ForwardedReceipts'

/** The trip link's shape, as the server checks it (parseSlug). */
const LINK = /^(?=.{3,60}$)[a-z0-9]+(?:-[a-z0-9]+)*$/

const EMPTY: TripInput = {
  name: '',
  destination: '',
  startDate: '',
  endDate: '',
  organizerName: '',
  description: '',
  costPerPersonCents: 0,
  installmentCount: 1,
  paymentDueDates: [],
  // New trips remind guests who owe 3 days before each due date, and on the day (issue #170).
  paymentReminderDays: 3,
  firstPaymentCents: null,
  paymentShares: null,
  galleryTitle: 'Photos',
  showGuestNames: false,
  paymentMethods: [],
  paymentInstructions: '',
  published: false,
  saveTheDate: false,
  timeZone: deviceTimeZone(),
  joinClosesAt: null,
  joinClosesZone: null,
  photos: [],
  highlights: [],
  keyDates: [],
  sections: [],
  addOns: [],
  itinerary: EMPTY_ITINERARY,
  maxGuests: null,
  joinMode: 'accept_first',
  refundPolicy: 'spot_filled',
  collectsPayments: true,
  // Late nudges are on for new trips (issue #170); trips from before stay as they were.
  options: { ...DEFAULT_TRIP_OPTIONS, lateNudges: true, joinNudges: true },
}

const field =
  'w-full rounded-[10px] border border-[#5B6B80] bg-white px-3.5 py-3 text-base text-ink focus:outline-none focus:ring-2 focus:ring-royal'
const outlineButton =
  'inline-flex min-h-[44px] items-center rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale'
const iconButton = 'rounded-lg p-2.5 text-muted hover:bg-ground hover:text-ink disabled:opacity-30'

/** The editor's steps, in order; `?step=` picks one. */
const STEPS = [
  'Trip basics',
  'Sign-ups and the trip page',
  'Rooms',
  'Pricing',
  'Payments',
  'Customization',
]

/**
 * Which help questions each step shows first (issue #66). Keyed by step name, so adding, splitting or reordering
 * steps doesn't show the wrong help. A new step needs its own HelpPage and at least one answer (CLAUDE.md,
 * "Organizer help").
 */
const HELP_PAGE_OF_STEP: Record<string, HelpPage> = {
  'Trip basics': 'editor:basics',
  'Sign-ups and the trip page': 'editor:signups',
  Rooms: 'editor:rooms',
  Pricing: 'editor:pricing',
  Payments: 'editor:payments',
  Customization: 'editor:customization',
}

/** What a guest would see for the trip as edited, before it is saved. */
function previewOf(
  trip: TripInput,
  slug: string,
  guests: Guest[],
  rooms: TripRoom[],
  waitlistBufferPercent: number,
  gifts: TripGift[]
): PublicTrip {
  const approved = guests.filter((g) => g.status === 'approved')
  // A gift link not claimed yet holds a spot: going, by the name on the gift (owner's decision, 2026-11-29).
  const openGifts = gifts.filter((g) => !g.claimedAt)
  return {
    ...trip,
    slug,
    isSample: false,
    sampleJoinOff: false,
    // The shared floor plan lives in the room planner; the editor's preview leaves it out.
    floorPlan: null,
    // The trip's questions live in Trip Control; the editor's preview leaves them out.
    faq: [],
    // Drawn when the trip is saved; the page itself never shows it.
    previewImage: null,
    joinCloses: trip.joinClosesAt ? closingTime(trip.joinClosesAt, closingZone(trip)) : null,
    joinClosed: joiningClosed(trip),
    // Only the trip's own days, as on the trip page (issue #174); one for accepted guests only shows with its lock.
    itinerary:
      trip.startDate && trip.endDate
        ? itineraryForGuests(trip.itinerary, trip)
        : trip.itinerary.days.length > 0
          ? trip.itinerary
          : null,
    // Dates only organizers see stay off the preview, as off the trip page (issue #117).
    keyDates: trip.keyDates
      .filter((k) => !k.organizersOnly)
      .map(({ date, label }) => ({ date, label })),
    paymentPlan: paymentPlan(
      trip.costPerPersonCents,
      trip.installmentCount,
      trip.firstPaymentCents,
      trip.paymentDueDates,
      trip.paymentShares
    ),
    rooms: trip.options.roomChoice
      ? rooms
          .filter((r) => r.id)
          .map((r) => ({
            id: r.id!,
            name: r.name,
            beds: r.beds,
            bedTypes: r.bedTypes,
            capacity: r.capacity,
            minPeople: r.minPeople,
            spotsLeft: guests.some((g) => g.roomId === r.id && g.wholeRoom)
              ? 0
              : Math.max(0, r.capacity - guests.filter((g) => g.roomId === r.id).length),
            priceCents: roomPrice(r, trip.costPerPersonCents),
            paymentPlan: paymentPlan(
              roomPrice(r, trip.costPerPersonCents),
              trip.installmentCount,
              trip.firstPaymentCents,
              trip.paymentDueDates,
              trip.paymentShares
            ),
            // The trip page never offers the upgrade; only the join page does.
            wholeRoom: null,
          }))
      : [],
    // Add-ons as guests will see them (issue #14), with places left counting guests who have each.
    addOns: trip.collectsPayments
      ? trip.addOns.map((a) => {
          const taken = guests.filter(
            (g) =>
              g.status !== 'declined' &&
              g.adjustments.some((x) => x.addOnId === a.id && !x.removedAt)
          ).length
          return {
            id: a.id,
            name: a.name,
            priceCents: a.priceCents,
            lastDay: a.lastDay,
            left: a.limit === null ? null : Math.max(0, a.limit - taken),
            closed: false,
          }
        })
      : [],
    goingCount: approved.length + openGifts.length,
    spotsTaken: approved.length + openGifts.length,
    // The preview shows the page as it takes sign-ups.
    signupsClosed: false,
    ended: false,
    waitlisting: waitlisting({ ...trip, waitlistBufferPercent }, guests),
    interestedCount: guests.filter((g) => g.status === 'interested').length,
    guestNames: trip.showGuestNames
      ? [
          ...approved.map((g) =>
            g.lastName ? `${g.firstName} ${g.lastName[0].toUpperCase()}.` : g.firstName
          ),
          ...openGifts.map((g) => giftShortName(g.name)),
        ]
      : null,
  }
}

/** The editable part of a loaded trip (drops id, slug, guests and updatedAt). */
function toInput(trip: OrganizerTrip): TripInput {
  const {
    id: _id,
    slug: _slug,
    guests: _guests,
    updatedAt: _updatedAt,
    waitlistBufferPercent: _buffer,
    ...input
  } = trip
  // The trip-wide note about paying became a note on each way to pay (owner's decision, 2026-12-17): copied into
  // every way without one, so guests keep seeing it, and saved that way on the next save.
  const note = input.paymentInstructions.trim()
  if (!note || input.paymentMethods.length === 0)
    return { ...input, paymentMethods: settle(input.paymentMethods, input.installmentCount) }
  return {
    ...input,
    paymentInstructions: '',
    paymentMethods: settle(
      input.paymentMethods.map((m) => (m.note ? m : { ...m, note })),
      input.installmentCount
    ),
  }
}

/** The photos on the trip's sections and its itinerary's days. */
const sectionPhotos = (trip: TripInput) => trip.sections.reduce((n, s) => n + s.photos.length, 0)
const itineraryPhotos = (trip: TripInput) =>
  trip.itinerary.days.reduce((n, d) => n + d.photos.length, 0)

/** Every photo on the trip, its sections' and itinerary's included: they share one limit (owner's decision, 2026-11-15). */
const photoCount = (trip: TripInput) =>
  trip.photos.length + sectionPhotos(trip) + itineraryPhotos(trip)

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function EditTripPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [trip, setTrip] = useState<TripInput>(EMPTY)
  const [slug, setSlug] = useState('')
  // The photo open full size from the Photos card (owner's ask, 2026-11-15).
  const [viewing, setViewing] = useState<number | null>(null)
  // The trip link as typed; saved only when it differs from `slug`.
  const [link, setLink] = useState('')
  const [guests, setGuests] = useState<Guest[]>([])
  const [gifts, setGifts] = useState<TripGift[]>([])
  // The organizer going on their own trip (issue #53): their guest row, and the step 2 answer not yet saved.
  const { user } = useUser()
  const [myGuestId, setMyGuestId] = useState<string | null>(null)
  const [goingWant, setGoingWant] = useState<boolean | null>(null)
  const [goingPhone, setGoingPhone] = useState(() => user?.primaryPhoneNumber?.phoneNumber ?? '')
  const going = guests.some((g) => g.id === myGuestId && g.status === 'approved')
  // Going as an organizer: their room, whose price is their part on a trip priced by room (owner's decision, 2026-11-28).
  const organizerRoomId = guests.find(
    (g) => g.id === myGuestId && g.organizer && g.status === 'approved'
  )?.roomId
  // The system's waitlist buffer, for the preview's "Join the waitlist" (a new trip uses the default until saved).
  const [buffer, setBuffer] = useState(10)
  const [loading, setLoading] = useState(Boolean(id))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const toast = useToast()
  const [preview, setPreview] = useState(false)
  // A new way to split the cost, waiting for the organizer to say go once they save (owner's decision, 2026-11-01:
  // no question while they try the ways out, one when it sticks).
  const [splitAsk, setSplitAsk] = useState<((go: boolean) => void) | null>(null)
  const [rooms, setRooms] = useState<TripRoom[]>([])
  // The trip's forwarded-receipts address (issue #12), saved on its own, not with the trip.
  const [receipts, setReceipts] = useState<TripReceipts | null>(null)
  const admin = useAdminView()
  // Key dates only organizers see are a paid feature (issue #117): a saved trip has it when an owner does, a new one
  // when its creator (its first owner) does. Null while asking.
  const [organizerDates, setOrganizerDates] = useState<boolean | null>(null)
  // Some payments paid a different way is a paid feature too (split_payments, 2026-12-17).
  const [paidElsewhereFeature, setPaidElsewhereFeature] = useState<boolean | null>(null)
  // And add-ons (issue #14).
  const [addOnsFeature, setAddOnsFeature] = useState<boolean | null>(null)
  // A save was tried with an add-on missing its name or price: say so beside the field.
  const [addOnsTried, setAddOnsTried] = useState(false)
  useEffect(() => {
    const ask = id
      ? api.getTripFeatures(id)
      : api.myFeatures().then((m) => m.features.filter((f) => f.has).map((f) => f.key))
    ask.then(
      (f) => {
        setOrganizerDates(f.includes('organizer_dates'))
        setPaidElsewhereFeature(f.includes('split_payments'))
        setAddOnsFeature(f.includes('add_ons'))
      },
      () => {
        setOrganizerDates(false)
        setPaidElsewhereFeature(false)
        setAddOnsFeature(false)
      }
    )
  }, [id])
  // "Some payments" are paid a different way" ticked: on once a way to pay goes to someone else, or ticked by hand
  // before anyone is added. Unticking asks first when it removes someone.
  const [paidElsewhereTicked, setPaidElsewhereTicked] = useState(false)
  const [untickAsk, setUntickAsk] = useState(false)
  // Publish and Unpublish on the last step save at once, after the change renders (issue #181).
  const [saveSoon, setSaveSoon] = useState(false)
  const toAdminView = useAdminFallback(id ?? '', 'edit')
  // What was last loaded or saved, to tell whether anything on screen is unsaved.
  const [savedTrip, setSavedTrip] = useState(JSON.stringify(EMPTY))
  const [savedRooms, setSavedRooms] = useState('[]')
  const [params, setParams] = useSearchParams()
  const asked = Math.min(STEPS.length, Math.max(1, Number(params.get('step')) || 1))
  // A trip that doesn't collect payments (issue #153) leaves out Pricing and Payments: the steps it shows, by number.
  const shown = trip.collectsPayments ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 6]
  // A step it leaves out (an old link) opens the next one it shows.
  const step = shown.find((n) => n >= asked) ?? STEPS.length
  const at = shown.indexOf(step)
  const next = shown[at + 1] ?? null
  const prev = shown[at - 1] ?? null
  const readiness = readinessOf(trip)
  // The checklist shows on drafts only: once the saved trip is published, it's gone (issue #181).
  const draft = Boolean(id) && !(JSON.parse(savedTrip) as TripInput).published
  // The steps the organizer has finished at least once on this device: only they show what's missing (issue #181).
  const [finished, setFinished] = useState<number[]>([])
  useEffect(() => setFinished(id ? finishedSteps(id) : []), [id])
  const roomsDirty = Boolean(id) && JSON.stringify(rooms) !== savedRooms
  const goingPending = Boolean(id) && goingWant === true && !going
  const dirty =
    JSON.stringify(trip) !== savedTrip ||
    (link.trim() !== '' && link.trim() !== slug) ||
    roomsDirty ||
    goingPending

  // Priced by room (step 4): the trip's price is the cheapest room's, so the trip page's "From $X" and anything that
  // falls back to the trip's price match a room guests can pick.
  const ownRoomPrices = trip.options.costSplit === 'room'
  const cheapestRoom = ownRoomPrices
    ? Math.min(...rooms.map((r) => r.priceCents ?? Infinity).filter((c) => c > 0))
    : 0
  useEffect(() => {
    if (
      Number.isFinite(cheapestRoom) &&
      cheapestRoom > 0 &&
      cheapestRoom !== trip.costPerPersonCents
    )
      setTrip((t) => ({ ...t, costPerPersonCents: cheapestRoom }))
  }, [cheapestRoom, trip.costPerPersonCents])

  // Rooms priced apart from the trip need guests to pick one (owner's decision, 2026-10-29): both switches stay on.
  const pricedApart = trip.collectsPayments && roomsPricedApart(rooms, trip.costPerPersonCents)
  // Priced by room (step 4), which a trip that doesn't collect payments never is.
  const byRoom = trip.collectsPayments && trip.options.costSplit === 'room'
  useEffect(() => {
    if (pricedApart && !(trip.options.roomChoice && trip.options.roomRequired))
      setTrip((t) => ({ ...t, options: { ...t.options, roomChoice: true, roomRequired: true } }))
  }, [pricedApart, trip.options.roomChoice, trip.options.roomRequired])

  // The browser asks before closing or reloading the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  /** Every step change saves first, so nothing is lost between steps; a failed save keeps you on the step. */
  async function goTo(n: number) {
    if (n === step) return
    if (dirty && !(await save())) return
    if (id) setFinished(finishStep(id, step))
    show(n)
  }
  const show = (n: number) => {
    // An error belongs to the step it was raised on; "Saved" carries over to the next one.
    setMessage((m) => (m?.kind === 'error' ? null : m))
    setParams(
      (q) => {
        const next = new URLSearchParams(q)
        if (n === 1) next.delete('step')
        else next.set('step', String(n))
        return next
      },
      { replace: true }
    )
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    if (!id) return
    api
      .getTrip(id, admin)
      .then((loaded) => {
        const { slug, guests } = loaded
        setTrip(toInput(loaded))
        // Stays ticked when the last person else is removed, until the organizer unticks it.
        setPaidElsewhereTicked(loaded.paymentMethods.some((m) => m.payee !== undefined))
        setSavedTrip(JSON.stringify(toInput(loaded)))
        setSlug(slug)
        setLink(slug)
        setGuests(guests)
        setGifts(loaded.gifts)
        setMyGuestId(loaded.myGuestId)
        setBuffer(loaded.waitlistBufferPercent)
        setReceipts(loaded.receipts)
      })
      .catch(
        (err) =>
          toAdminView(err) || setMessage({ kind: 'error', text: 'This trip could not be loaded.' })
      )
      .finally(() => setLoading(false))
    api
      .getRooms(id, admin)
      .then((r) => {
        setRooms(r)
        setSavedRooms(JSON.stringify(r))
      })
      .catch(() => setMessage({ kind: 'error', text: 'The rooms could not be loaded.' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, admin])

  const set = <K extends keyof TripInput>(key: K, value: TripInput[K]) =>
    setTrip((t) => ({ ...t, [key]: value }))
  const setPrice = useCallback((v: number) => setTrip((t) => ({ ...t, costPerPersonCents: v })), [])
  const setOption = <K extends keyof TripOptions>(key: K, value: TripOptions[K]) =>
    setTrip((t) => ({ ...t, options: { ...t.options, [key]: value } }))

  // Problems the screen can see before saving, shown beside their fields; the server checks everything again.
  const linkProblem =
    link.trim() && link.trim() !== slug && !LINK.test(link.trim().toLowerCase())
      ? 'Use 3 to 60 lowercase letters, numbers and single hyphens, like mv-2027.'
      : null

  // Guests who signed keep the price they signed, whatever the trip's price becomes.
  const signedGuests = guests.filter((g) => g.signedAt && g.status !== 'declined')
  const savedSplit = (JSON.parse(savedTrip) as TripInput).options?.costSplit

  const paidElsewhereOn =
    paidElsewhereTicked ||
    trip.paymentMethods.some((m) => m.payee !== undefined) ||
    splitsWaysToPay(trip.paymentMethods)

  // Joining closes before the trip's first day (issue #182): on that day sign-ups close anyway.
  const closesProblem =
    trip.joinClosesAt && trip.startDate && trip.joinClosesAt.slice(0, 10) >= trip.startDate
      ? 'Pick a time before the trip starts.'
      : null

  const goingPhoneProblem =
    goingPending && goingPhone.replace(/\D/g, '').length < 7 ? 'Add a phone number.' : null

  /** Saves the trip and, when they changed, its rooms. True when everything saved. */
  async function save(): Promise<boolean> {
    const roomsBad = roomsDirty && rooms.some((r) => roomProblem(r))
    // A trip that doesn't collect payments (issue #153) never shows Pricing or Payments, so nothing there can be wrong.
    const pays = trip.collectsPayments
    const roomPricesBad =
      pays &&
      roomsDirty &&
      trip.options.costSplit === 'room' &&
      rooms.some((r) => roomProblem(r, true))
    const methodsBad =
      pays &&
      (trip.paymentMethods.some((m) => methodProblem(m)) ||
        unpaid(withWays(trip).paymentMethods, trip.installmentCount) !== null ||
        paidToProblem(trip.paymentMethods, trip.installmentCount) !== null)
    const planBad =
      pays &&
      (trip.paymentDueDates.some((d, i) => i > 0 && d < trip.paymentDueDates[i - 1]) ||
        (trip.firstPaymentCents ?? 0) > trip.costPerPersonCents ||
        sharesProblem(
          trip.paymentShares,
          trip.costPerPersonCents,
          trip.options.costSplit === 'room' && roomsPricedApart(rooms, trip.costPerPersonCents)
        ) !== null)
    const addOnsBad = pays && trip.addOns.some((a) => addOnProblem(a))
    if (addOnsBad) setAddOnsTried(true)
    // A problem can sit on another step than this one: open that step, where it shows beside its field.
    const problemStep = closesProblem
      ? 1
      : goingPhoneProblem
        ? 2
        : roomsBad
          ? 3
          : roomPricesBad || addOnsBad
            ? 4
            : methodsBad || planBad
              ? 5
              : linkProblem
                ? 6
                : 0
    if (problemStep) {
      show(problemStep)
      setMessage({
        kind: 'error',
        text: `Nothing saved yet. Fix the fields marked on this step (${STEPS[problemStep - 1]}).`,
      })
      return false
    }
    if (
      id &&
      savedSplit !== trip.options.costSplit &&
      signedGuests.length > 0 &&
      !(await new Promise<boolean>((resolve) => setSplitAsk(() => resolve)))
    )
      return false
    setSaving(true)
    setMessage(null)
    try {
      const chosen = link.trim() && link.trim() !== slug ? link.trim() : undefined
      if (id) {
        const saved = await api.updateTrip(id, withWays(trip), chosen)
        setSlug(saved.slug)
        setLink(saved.slug)
        setSavedTrip(JSON.stringify(trip))
        if (roomsDirty) {
          const savedList = await api.setRooms(id, rooms)
          setRooms(savedList)
          setSavedRooms(JSON.stringify(savedList))
          // A removed room is cleared from its guests.
          setGuests((await api.getTrip(id)).guests)
        }
        // "Yes, I'm going" on step 2 takes the organizer's spot once the trip saved (issue #53).
        if (goingPending) {
          const after = await api.goingToo(id, {
            name: user?.fullName || trip.organizerName,
            email: user?.primaryEmailAddress?.emailAddress ?? '',
            phone: goingPhone,
          })
          setGuests(after.guests)
          setMyGuestId(after.myGuestId)
          setGoingWant(null)
        }
        toast({
          text: trip.published ? 'Saved. Guests see the changes now.' : 'Saved as a draft.',
        })
      } else {
        const created = await api.createTrip(withWays(trip), chosen)
        finishStep(created.id, step)
        // A new trip is made on its first save, and the editor carries on at the next step.
        setSavedTrip(JSON.stringify(trip))
        navigate(`/organize/${created.id}?step=${next ?? STEPS.length}`, {
          replace: true,
        })
        return false
      }
      return true
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Saving failed.' })
      return false
    } finally {
      setSaving(false)
    }
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    const room = MAX_TRIP_PHOTOS - photoCount(trip)
    const picked = Array.from(files).slice(0, room)
    setUploading(true)
    setMessage(null)
    try {
      for (const file of picked) {
        const blob = await shrinkPhoto(file)
        const { url } = await api.uploadPhoto(blob, file.name.replace(/\.\w+$/, '') + '.jpg')
        setTrip((t) => ({ ...t, photos: [...t.photos, { url, caption: '' }] }))
      }
      if (files.length > room)
        setMessage({
          kind: 'error',
          text: `A trip can have ${MAX_TRIP_PHOTOS} photos, your sections' and itinerary's included. Extra ones were skipped.`,
        })
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'A photo failed to upload.',
      })
    } finally {
      setUploading(false)
    }
  }

  useEffect(() => {
    if (!saveSoon) return
    setSaveSoon(false)
    void save()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per Publish or Unpublish press
  }, [saveSoon])

  if (loading) return <div className="min-h-screen bg-ground" aria-busy="true" />

  const guestUrl = slug ? `${window.location.origin}/t/${slug}` : ''

  return (
    <div className="min-h-screen pb-44">
      {/* pb-44: room so the Help button, lifted above a toast, never covers the last Save. */}
      <HelpButton page={HELP_PAGE_OF_STEP[STEPS[step - 1]] ?? 'editor:basics'} tripId={id} />
      <div className="sticky top-0 z-10 border-b border-rule bg-ground/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <Logo />
          {/* On a phone the buttons show their icons only, so the header stays on one line. */}
          <div className="flex shrink-0 items-center gap-2">
            {id && (
              <Link
                to={admin ? `/admin/trips/${id}/control` : `/organize/${id}/control`}
                onClick={(e) => {
                  if (dirty && !window.confirm('Leave without saving your changes?'))
                    e.preventDefault()
                }}
                aria-label="Control panel"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-royal px-2.5 font-semibold text-royal sm:px-4"
              >
                <Gauge className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Control panel</span>
              </Link>
            )}
            <AccountMenu />
          </div>
        </div>
      </div>

      {splitAsk && savedSplit && (
        <ConfirmDialog
          title={`Save “${COST_SPLIT_LABELS[trip.options.costSplit]}”?`}
          confirmLabel="Save"
          onConfirm={() => {
            splitAsk(true)
            setSplitAsk(null)
          }}
          onCancel={() => {
            splitAsk(false)
            setSplitAsk(null)
          }}
        >
          <p>
            You changed how the trip splits the cost from “{COST_SPLIT_LABELS[savedSplit]}” to “
            {COST_SPLIT_LABELS[trip.options.costSplit]}”.
          </p>
          <p className="mt-2">
            {signedGuests.length === 1
              ? 'This guest has already signed and keeps'
              : `These ${signedGuests.length} guests have already signed and keep`}{' '}
            the price they signed:{' '}
            {signedGuests
              .map(
                (g) =>
                  `${g.firstName} ${g.lastName}`.trim() +
                  (g.terms ? ` (${money(g.terms.priceCents)})` : '')
              )
              .join(', ')}
            . The new way prices new sign-ups only.
          </p>
        </ConfirmDialog>
      )}
      {id && (
        <TripBanner
          name={trip.name}
          cover={trip.photos[0]?.url}
          url={slug ? `${window.location.origin}/t/${slug}` : ''}
          published={trip.published}
          preview={preview}
          onPreview={() => setPreview((p) => !p)}
        />
      )}
      {preview ? (
        <TripView trip={previewOf(trip, slug, guests, rooms, buffer, gifts)} preview />
      ) : (
        <StepsFrame
          title={admin ? 'View trip' : id ? 'Edit trip' : 'New trip'}
          steps={shown.map((n) => STEPS[n - 1])}
          step={at + 1}
          onStep={(i) => goTo(shown[i - 1])}
          missing={
            draft
              ? Object.fromEntries(
                  shown.map((n, i) => [
                    i + 1,
                    finished.includes(n)
                      ? readiness.missing.filter((m) => m.step === n).map((m) => m.todo)
                      : [],
                  ])
                )
              : undefined
          }
        >
          {admin && id && <AdminViewNote tripId={id} />}
          {/* An admin's look changes nothing: every field and button on the steps is disabled. */}
          <fieldset
            disabled={admin}
            className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0 [&_input:disabled]:bg-ground [&_select:disabled]:bg-ground [&_textarea:disabled]:bg-ground"
          >
            {step === 1 && (
              <>
                <Card title="The basics">
                  <Text
                    label="Trip name"
                    value={trip.name}
                    onChange={(v) => set('name', v)}
                    placeholder="MV Beach House 2027"
                  />
                  <Text
                    label="Destination"
                    value={trip.destination}
                    onChange={(v) => set('destination', v)}
                    placeholder="Martha's Vineyard, MA"
                  />
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
                    <Text
                      label="Starts"
                      type="date"
                      value={trip.startDate}
                      onChange={(v) => set('startDate', v)}
                    />
                    <Text
                      label="Ends"
                      type="date"
                      value={trip.endDate}
                      onChange={(v) => set('endDate', v)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-semibold">Time zone</span>
                    <Dropdown
                      label="Time zone"
                      value={trip.timeZone}
                      options={timeZoneOptions(trip.timeZone)}
                      onChange={(v) => set('timeZone', v)}
                    />
                    <span className="text-sm text-muted">
                      Where the trip is. Sign-ups close at midnight there when the trip starts.
                    </span>
                  </div>
                  <JoinClosesField
                    value={trip.joinClosesAt}
                    onChange={(v) =>
                      setTrip((t) => ({
                        ...t,
                        joinClosesAt: v,
                        // A closing time starts on the trip's own zone; clearing it clears the pick too.
                        joinClosesZone: v ? (t.joinClosesZone ?? t.timeZone) : null,
                      }))
                    }
                    zone={closingZone(trip)}
                    onZone={(z) => set('joinClosesZone', z)}
                    problem={closesProblem}
                  />
                  <Text
                    label="Hosted by"
                    value={trip.organizerName}
                    onChange={(v) => set('organizerName', v)}
                    placeholder="Your first name"
                  />
                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    About the trip
                    <textarea
                      className={`${field} min-h-[120px]`}
                      value={trip.description}
                      onChange={(e) => set('description', e.target.value)}
                      placeholder="What the trip is, in a few sentences."
                    />
                    <FormattingHint />
                  </label>
                  <CollectsPaymentsQuestion
                    value={trip.collectsPayments}
                    locked={guests.some((g) => !g.organizer)}
                    onChange={(v) =>
                      setTrip((t) => ({
                        ...t,
                        collectsPayments: v,
                        // Paying first needs a payment: without payments the nearest is the first to join getting in.
                        joinMode: !v && t.joinMode === 'pay_first' ? 'first_come' : t.joinMode,
                      }))
                    }
                  />
                </Card>
                <Card title="Key dates">
                  {trip.keyDates.map((d, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center gap-2 border-b border-rule pb-3 last:border-0"
                    >
                      <input
                        type="date"
                        className={`${field} min-w-0 flex-[1_1_150px]`}
                        aria-label="Date"
                        value={d.date}
                        onChange={(e) =>
                          set(
                            'keyDates',
                            trip.keyDates.map((x, j) =>
                              j === i ? { ...x, date: e.target.value } : x
                            )
                          )
                        }
                      />
                      <input
                        className={`${field} min-w-0 flex-[3_1_200px]`}
                        aria-label="What happens"
                        placeholder="What’s happening?"
                        value={d.label}
                        onChange={(e) =>
                          set(
                            'keyDates',
                            trip.keyDates.map((x, j) =>
                              j === i ? { ...x, label: e.target.value } : x
                            )
                          )
                        }
                      />
                      <button
                        type="button"
                        className={iconButton}
                        aria-label="Remove date"
                        onClick={() =>
                          set(
                            'keyDates',
                            trip.keyDates.filter((_, j) => j !== i)
                          )
                        }
                      >
                        <Trash2 className="h-5 w-5" aria-hidden="true" />
                      </button>
                      <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-sm font-semibold text-body">
                          {d.organizersOnly ? 'Email organizers' : 'Email accepted guests'}
                        </span>
                        <Dropdown
                          label={d.organizersOnly ? 'Email organizers' : 'Email accepted guests'}
                          className="w-full sm:w-[220px]"
                          value={d.remindDaysBefore ?? null}
                          options={REMIND_OPTIONS}
                          onChange={(v) =>
                            set(
                              'keyDates',
                              trip.keyDates.map((x, j) => {
                                if (j !== i) return x
                                const { remindDaysBefore: _, ...rest } = x
                                return v === null ? rest : { ...rest, remindDaysBefore: v }
                              })
                            )
                          }
                        />
                      </div>
                      {organizerDates !== null && (
                        <OrganizerOnlyTick
                          checked={Boolean(d.organizersOnly)}
                          locked={!organizerDates}
                          onChange={(on) =>
                            set(
                              'keyDates',
                              trip.keyDates.map((x, j) => {
                                if (j !== i) return x
                                const { organizersOnly: _, ...rest } = x
                                return on ? { ...rest, organizersOnly: true } : rest
                              })
                            )
                          }
                        />
                      )}
                      {/* Ideas to tap while the line has no label yet, like section titles; each fills in only the
                          label, and one another line already uses isn't offered again. */}
                      {!d.label.trim() && (
                        <div
                          role="group"
                          aria-label="Ideas"
                          className="flex w-full flex-col gap-2 pt-1"
                        >
                          <span className="text-sm font-semibold text-body">Ideas</span>
                          <div className="flex flex-wrap gap-2">
                            {KEY_DATE_IDEAS.filter(
                              (idea) => !trip.keyDates.some((x) => x.label.trim() === idea)
                            ).map((idea) => (
                              <button
                                key={idea}
                                type="button"
                                onClick={() =>
                                  set(
                                    'keyDates',
                                    trip.keyDates.map((x, j) =>
                                      j === i ? { ...x, label: idea } : x
                                    )
                                  )
                                }
                                className="min-h-[44px] rounded-full border-[1.5px] border-royal bg-white px-4 text-[15px] font-semibold text-royal hover:bg-royal-pale"
                              >
                                {idea}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  <AddButton
                    onClick={() => set('keyDates', [...trip.keyDates, { date: '', label: '' }])}
                  >
                    Add date
                  </AddButton>
                  <p className="text-sm text-muted">
                    Dates sort themselves when you save. A reminder goes out in the morning, by
                    email, with a link to stop them.
                    {trip.collectsPayments && ' Payment due dates go in step 5, Payments.'}
                  </p>
                </Card>
              </>
            )}

            {step === 2 && (
              <>
                <Card title="Registration options">
                  <Toggle
                    checked={trip.saveTheDate}
                    onChange={(v) => set('saveTheDate', v)}
                    label="Save the date"
                    hint={
                      trip.saveTheDate
                        ? 'The trip page shows “I’m interested” and nobody can sign up. Launch Trip Sign-Ups from Trip Control’s Actions, which can email everyone interested, or turn this off.'
                        : 'Collect interest before sign-ups open: the trip page shows “I’m interested” instead of “I want to join”.'
                    }
                  />
                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    What guests read by the sign-up button
                    <textarea
                      className={`${field} min-h-[80px]`}
                      value={
                        trip.options.signupNote ||
                        defaultSignupNote(trip.organizerName, trip.joinMode, trip.collectsPayments)
                      }
                      maxLength={500}
                      onChange={(e) => {
                        // Left as the default, it stays empty, so it follows the host's name and the join mode.
                        const v = e.target.value
                        const fallback = defaultSignupNote(
                          trip.organizerName,
                          trip.joinMode,
                          trip.collectsPayments
                        )
                        setOption('signupNote', v.trim() === fallback ? '' : v)
                      }}
                    />
                    <span className="font-normal text-muted">
                      Starts with our default. Change it to say it your way.
                    </span>
                  </label>
                  <Text
                    label="Max trip attendees"
                    type="number"
                    value={trip.maxGuests ? String(trip.maxGuests) : ''}
                    onChange={(v) =>
                      set('maxGuests', v ? Math.max(1, Math.round(Number(v))) : null)
                    }
                    placeholder="No limit"
                  />
                  {id && !admin && (
                    <GoingQuestion
                      signs={trip.collectsPayments}
                      going={going}
                      want={goingWant}
                      phone={goingPhone}
                      phoneProblem={goingPhoneProblem}
                      onWant={setGoingWant}
                      onPhone={setGoingPhone}
                    />
                  )}
                  <fieldset className="flex flex-col gap-2.5">
                    <legend className="mb-1 text-sm font-semibold">Who gets a spot</legend>
                    <p className="mb-1 text-sm text-muted">
                      {trip.collectsPayments
                        ? 'Guests sign in and sign the trip agreement before they get a spot. You choose whether they pay before or after you accept them.'
                        : 'Guests sign in and press Join. You choose whether you accept each one, or the first to join get in.'}
                    </p>
                    {guests.some((g) => g.signedAt) && (
                      <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-ink">
                        Guests have signed under this choice, so it can’t change now.
                      </p>
                    )}
                    {(trip.collectsPayments ? JOIN_MODES : JOIN_MODES_NO_PAYMENTS).map((m) => (
                      <label
                        key={m.value}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 ${
                          trip.joinMode === m.value ? 'border-royal bg-royal-pale' : 'border-rule'
                        }`}
                      >
                        <input
                          type="radio"
                          name="joinMode"
                          checked={trip.joinMode === m.value}
                          disabled={guests.some((g) => g.signedAt)}
                          onChange={() => set('joinMode', m.value)}
                          className="mt-1 h-4 w-4 accent-royal"
                        />
                        <span className="flex flex-col gap-0.5">
                          <span className="font-semibold">{m.label}</span>
                          <span className="text-sm text-muted">{m.hint}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <Toggle
                    checked={trip.options.joinNudges}
                    onChange={(v) => setOption('joinNudges', v)}
                    label="Nudge people who didn’t finish joining"
                    hint={`Someone who signs in to join and doesn’t ${trip.collectsPayments ? 'sign' : 'press Join'} gets a friendly email 2 days later and again a week later. Never while the trip is full or after it starts, and never to someone with a gift waiting.`}
                  />
                  {trip.collectsPayments && (
                    <fieldset className="flex flex-col gap-2.5">
                      <legend className="mb-1 text-sm font-semibold">
                        Refunds when someone drops out
                      </legend>
                      <p className="mb-1 text-sm text-muted">
                        Whatever you pick, anyone you turn down or remove gets everything back.
                      </p>
                      {guests.some((g) => g.signedAt) && (
                        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-ink">
                          Guests have signed under these terms, so they can’t change now.
                        </p>
                      )}
                      {REFUND_POLICIES.map((r) => (
                        <label
                          key={r.value}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 ${
                            trip.refundPolicy === r.value
                              ? 'border-royal bg-royal-pale'
                              : 'border-rule'
                          }`}
                        >
                          <input
                            type="radio"
                            name="refundPolicy"
                            checked={trip.refundPolicy === r.value}
                            disabled={guests.some((g) => g.signedAt)}
                            onChange={() => set('refundPolicy', r.value)}
                            className="mt-1 h-4 w-4 accent-royal"
                          />
                          <span className="flex flex-col gap-0.5">
                            <span className="font-semibold">{r.label}</span>
                            <span className="text-sm text-muted">{r.hint}</span>
                          </span>
                        </label>
                      ))}
                      <SuggestTerms tripId={id} />
                    </fieldset>
                  )}
                  {trip.collectsPayments && <AgreementButton tripId={id} />}
                </Card>
                <Card title="Who's going">
                  <Toggle
                    checked={trip.showGuestNames}
                    onChange={(v) => set('showGuestNames', v)}
                    label="Show accepted guests' names on the trip page"
                    hint="Shown as first name and last initial. People not yet accepted are never listed."
                  />
                  <p className="text-sm text-muted">
                    {guests.filter((g) => g.status === 'approved').length} accepted ·{' '}
                    {guests.filter((g) => g.status === 'interested').length} pending
                  </p>
                </Card>
                <Card title="Photos">
                  <Text
                    label="Section title"
                    value={trip.galleryTitle}
                    onChange={(v) => set('galleryTitle', v)}
                    placeholder="The house, The resort, Where we're staying…"
                  />
                  <p className="text-sm text-muted">
                    The first photo is the cover. The section shows once there are two or more. Up
                    to {MAX_TRIP_PHOTOS} photos on the trip, your sections&apos; and
                    itinerary&apos;s included.
                  </p>
                  <PhotoList
                    photos={trip.photos}
                    onChange={(photos) => set('photos', photos)}
                    onOpen={setViewing}
                    captions
                  />
                  {viewing !== null && trip.photos[viewing] && (
                    <Lightbox
                      photos={trip.photos}
                      index={viewing}
                      onIndex={setViewing}
                      onClose={() => setViewing(null)}
                    />
                  )}
                  {photoCount(trip) >= MAX_TRIP_PHOTOS ? (
                    <p className="text-sm text-muted">
                      The trip has {MAX_TRIP_PHOTOS} photos, your sections&apos; and
                      itinerary&apos;s included. Remove one to add more.
                    </p>
                  ) : (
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
                </Card>
                <Card title="Highlights">
                  <p className="text-sm text-muted">
                    The cards under the description: where you stay, how you get there, the big
                    moments.
                  </p>
                  {trip.highlights.map((h, i) => {
                    const update = (patch: Partial<typeof h>) =>
                      set(
                        'highlights',
                        trip.highlights.map((x, j) => (j === i ? { ...x, ...patch } : x))
                      )
                    return (
                      <div
                        key={i}
                        className="flex flex-col gap-2 rounded-xl border border-rule p-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Dropdown<HighlightIcon>
                            className="min-w-0 flex-[1_1_140px]"
                            label="Icon"
                            value={h.icon}
                            options={HIGHLIGHT_ICON_OPTIONS}
                            onChange={(icon) => update({ icon })}
                          />
                          <input
                            className={`${field} min-w-0 flex-[2_1_180px]`}
                            aria-label="Highlight title"
                            placeholder="Beach house"
                            value={h.title}
                            onChange={(e) => update({ title: e.target.value })}
                          />
                          <Reorder
                            index={i}
                            length={trip.highlights.length}
                            name="highlight"
                            onMove={(to) => set('highlights', move(trip.highlights, i, to))}
                            onRemove={() =>
                              set(
                                'highlights',
                                trip.highlights.filter((_, j) => j !== i)
                              )
                            }
                          />
                        </div>
                        <input
                          className={field}
                          aria-label="Highlight detail"
                          placeholder="Sleeps 10, five minutes' walk to the beach"
                          value={h.detail}
                          onChange={(e) => update({ detail: e.target.value })}
                        />
                      </div>
                    )
                  })}
                  {trip.highlights.length < 8 && (
                    <AddButton
                      onClick={() =>
                        set('highlights', [
                          ...trip.highlights,
                          { icon: 'star', title: '', detail: '' },
                        ])
                      }
                    >
                      Add highlight
                    </AddButton>
                  )}
                </Card>
                <Card title="Itinerary">
                  <ItineraryEditor
                    itinerary={trip.itinerary}
                    startDate={trip.startDate}
                    endDate={trip.endDate}
                    tripName={trip.name}
                    otherPhotos={trip.photos.length + sectionPhotos(trip)}
                    onChange={(itinerary) => set('itinerary', itinerary)}
                  />
                </Card>
                <Card title="Sections">
                  <SectionsEditor
                    sections={trip.sections}
                    otherPhotos={trip.photos.length + itineraryPhotos(trip)}
                    onChange={(sections) => set('sections', sections)}
                  />
                </Card>
              </>
            )}

            {step === 6 && (
              <>
                <Card title="Customization">
                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    Trip link
                    <span className="flex items-stretch overflow-hidden rounded-[10px] border border-[#5B6B80] bg-white focus-within:ring-2 focus-within:ring-royal">
                      <span className="flex items-center bg-ground px-3 text-base font-normal text-muted">
                        /t/
                      </span>
                      <input
                        className="min-w-0 flex-1 px-3 py-3 text-base font-normal text-ink focus:outline-none"
                        value={link}
                        onChange={(e) => setLink(e.target.value)}
                        placeholder={id ? '' : 'Made from the trip name if left blank'}
                        maxLength={60}
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                    </span>
                    {linkProblem ? (
                      <span className="font-semibold text-[#B42318]">{linkProblem}</span>
                    ) : (
                      <span className="font-normal text-muted">
                        Letters, numbers and hyphens, like mv-2027.
                      </span>
                    )}
                  </label>
                  {id && trip.published && link.trim() && link.trim() !== slug && (
                    <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-ink">
                      Saving changes the link. The old one, /t/{slug}, will stop working, so share
                      the new one with your crew.
                    </p>
                  )}
                </Card>
                <PublishPanel
                  r={readiness}
                  published={(JSON.parse(savedTrip) as TripInput).published}
                  busy={saving || uploading}
                  onStep={(n) => void goTo(n)}
                  onPublish={(v) => {
                    set('published', v)
                    setSaveSoon(true)
                  }}
                  live={
                    guestUrl && (
                      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3">
                        <a
                          href={guestUrl}
                          className="min-w-0 flex-1 break-all text-sm font-semibold text-royal"
                        >
                          {guestUrl}
                        </a>
                        <CopyLink url={guestUrl} />
                      </div>
                    )
                  }
                />
              </>
            )}

            {step === 3 && (
              <>
                <Card title="Room choice">
                  {pricedApart && (
                    <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-ink">
                      {ROOMS_PRICED_APART} Room prices are set in step 4.
                    </p>
                  )}
                  <Toggle
                    disabled={pricedApart || byRoom}
                    checked={trip.options.roomChoice}
                    onChange={(v) =>
                      setTrip((t) => ({
                        ...t,
                        options: { ...t.options, roomChoice: v, roomRequired: v },
                      }))
                    }
                    label="Guests pick their room"
                    hint={
                      byRoom
                        ? 'Guests pick one of the rooms below when they sign up, and the trip page shows who’s in each. Always on while the trip prices by room (step 4).'
                        : 'Guests pick one of the rooms below when they sign up, and the trip page shows who’s in each. Off: you place guests in rooms.'
                    }
                  />
                </Card>
                {id ? (
                  <RoomsEditor
                    rooms={rooms}
                    setRooms={setRooms}
                    guestsPick={trip.options.roomChoice}
                  />
                ) : (
                  <NeedsTrip />
                )}
                {id && rooms.filter((r) => r.id).length >= 2 && <PlannerEntry tripId={id} />}
              </>
            )}

            {step === 4 && (
              <>
                {id ? (
                  <>
                    <PricingStep
                      tripId={id}
                      options={trip.options}
                      setOptions={(patch) =>
                        setTrip((t) => ({ ...t, options: { ...t.options, ...patch } }))
                      }
                      costCents={trip.costPerPersonCents}
                      onCost={setPrice}
                      maxGuests={trip.maxGuests}
                      going={going}
                      rooms={rooms}
                      setRooms={setRooms}
                      organizerRoomId={organizerRoomId}
                    />
                    {addOnsFeature !== null && (
                      <AddOnsCard
                        addOns={trip.addOns}
                        onChange={(v) => set('addOns', v)}
                        locked={!addOnsFeature}
                        showProblems={addOnsTried}
                      />
                    )}
                  </>
                ) : (
                  <NeedsTrip />
                )}
              </>
            )}

            {step === 5 && (
              <>
                <PaymentsExplainer />
                {id ? (
                  <>
                    <PaymentPlanCard
                      rooms={trip.options.costSplit === 'room' ? rooms : []}
                      startDate={trip.startDate}
                      costCents={trip.costPerPersonCents}
                      installments={trip.installmentCount}
                      onInstallments={(v) => set('installmentCount', v)}
                      dueDates={trip.paymentDueDates}
                      onDueDates={(v) => set('paymentDueDates', v)}
                      firstPaymentCents={trip.firstPaymentCents}
                      onFirstPayment={(v) => set('firstPaymentCents', v)}
                      shares={trip.paymentShares}
                      onShares={(v) => set('paymentShares', v)}
                      depositKept={trip.refundPolicy === 'first_payment_kept'}
                      onDepositKept={(kept) =>
                        set('refundPolicy', kept ? 'first_payment_kept' : 'spot_filled')
                      }
                      depositKeptLocked={guests.some((g) => g.signedAt)}
                      reminderDays={trip.paymentReminderDays}
                      onReminderDays={(v) => set('paymentReminderDays', v)}
                      lateNudges={trip.options.lateNudges}
                      onLateNudges={(v) => setOption('lateNudges', v)}
                    />
                  </>
                ) : (
                  <NeedsTrip />
                )}
                <Card title="How to pay">
                  <PaymentMethodsEditor
                    methods={trip.paymentMethods}
                    onChange={(v) => set('paymentMethods', v)}
                    count={trip.installmentCount}
                    grouped={paidElsewhereOn}
                    tick={
                      trip.installmentCount > 1 &&
                      trip.costPerPersonCents > 0 && (
                        <SplitPaymentsTick
                          checked={paidElsewhereOn}
                          locked={paidElsewhereFeature === false}
                          onChange={(on) => {
                            if (on) setPaidElsewhereTicked(true)
                            else if (trip.paymentMethods.some((m) => m.payee !== undefined))
                              setUntickAsk(true)
                            else {
                              setPaidElsewhereTicked(false)
                              set('paymentMethods', allToYou(trip.paymentMethods))
                            }
                          }}
                        />
                      )
                    }
                  />
                  {untickAsk && (
                    <ConfirmDialog
                      title="Send every payment to you?"
                      confirmLabel="Yes, send every payment to me"
                      onCancel={() => setUntickAsk(false)}
                      onConfirm={() => {
                        setUntickAsk(false)
                        setPaidElsewhereTicked(false)
                        set('paymentMethods', allToYou(trip.paymentMethods))
                      }}
                    >
                      {`${payeesOf(trip.paymentMethods).join(' and ') || 'Everyone else you added'} and the ways to pay them are removed. Nothing changes for guests until you save.`}
                    </ConfirmDialog>
                  )}
                  {/* Only a trip with no ways to pay still keeps its old note for the whole trip. */}
                  {trip.paymentInstructions && (
                    <label className="flex flex-col gap-1.5 text-sm font-semibold">
                      Anything else about paying (optional)
                      <textarea
                        className={`${field} min-h-[80px] font-normal`}
                        value={trip.paymentInstructions}
                        onChange={(e) => set('paymentInstructions', e.target.value)}
                      />
                    </label>
                  )}
                  <span className="text-sm text-muted">
                    {trip.joinMode === 'accept_first'
                      ? 'Only guests you accepted see these. They never appear on the public trip page.'
                      : 'Only guests who signed in and signed the trip agreement see these. They never appear on the public trip page.'}
                  </span>
                </Card>
                {id && receipts && (
                  <ReceiptsAddressCard
                    tripId={id}
                    receipts={receipts}
                    suggestion={slug}
                    onSaved={setReceipts}
                  >
                    <Toggle
                      checked={trip.options.confirmReceipts}
                      onChange={(v) => setOption('confirmReceipts', v)}
                      label="Confirm guests’ receipts as they arrive"
                      hint={
                        <>
                          <strong className="text-ink">On:</strong> a receipt a guest forwards that
                          says who paid and how much is confirmed right away.
                          <br />
                          <strong className="text-ink">Off:</strong> it waits in Actions for you to
                          confirm.
                          <br />
                          Receipts you forward are always confirmed. Anyone can edit an email before
                          forwarding it, so turn this on only for a crew you trust.
                        </>
                      }
                    />
                  </ReceiptsAddressCard>
                )}
              </>
            )}
          </fieldset>

          <div className="flex flex-col gap-2">
            {message && (
              <p
                role={message.kind === 'error' ? 'alert' : 'status'}
                className={`text-sm font-semibold ${
                  message.kind === 'ok' ? 'text-royal' : 'text-[#B42318]'
                }`}
              >
                {message.text}
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-3">
              {prev ? (
                <button
                  type="button"
                  onClick={() => goTo(prev)}
                  disabled={saving || uploading}
                  className={outlineButton}
                >
                  Back
                </button>
              ) : (
                <span />
              )}
              {!(admin && step === STEPS.length) && (
                <button
                  type="button"
                  onClick={() => (next ? goTo(next) : void save())}
                  disabled={saving || uploading}
                  className="min-h-[44px] rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60"
                >
                  {saving
                    ? 'Saving…'
                    : !id
                      ? 'Create trip and continue'
                      : !next
                        ? 'Save'
                        : dirty
                          ? `Save and continue to ${STEPS[next - 1]}`
                          : `Continue to ${STEPS[next - 1]}`}
                </button>
              )}
            </div>
            {dirty && !saving && (
              <p className="text-sm text-muted">
                You have unsaved changes. They save when you change step.
              </p>
            )}
          </div>
        </StepsFrame>
      )}
    </div>
  )
}

/** The top of the Payments step: how payments run on Travel HQ, in four short steps (owner's ask, 2026-11-01). */
function PaymentsExplainer() {
  return (
    <section className="flex flex-col gap-2 rounded-xl bg-royal-pale px-4 py-3 text-ink">
      <p className="flex items-center gap-3 font-semibold">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-royal">
          <CalendarClock className="h-5 w-5" aria-hidden="true" />
        </span>
        How payments work
      </p>
      <ol className="list-decimal pl-5 text-sm">
        <li>Set the plan below: how many payments, and when each is due. Every guest signs it.</li>
        <li>Guests pay you directly, the ways you list. Travel HQ never touches the money.</li>
        <li>They tell you when they’ve paid, or forward the receipt, and you confirm it.</li>
        <li>
          We email anyone who still owes before each due date and on the day, and nudge anyone who’s
          late. You choose below.
        </li>
      </ol>
      <p className="text-sm">
        Change the plan later and only new sign-ups get it; guests who signed keep theirs.
      </p>
    </section>
  )
}

/**
 * Above the steps: which trip this is, its cover, name and link, so it's clear what's being edited (owner's ask,
 * 2026-11-01, after Trip Control's "Advertise your trip"), with the Preview button.
 */
function TripBanner({
  name,
  cover,
  url,
  published,
  preview,
  onPreview,
}: {
  name: string
  cover?: string
  url: string
  published: boolean
  preview: boolean
  onPreview: () => void
}) {
  return (
    <div className="mx-auto max-w-[1120px] px-5 pt-6">
      <section className="flex flex-wrap items-center gap-4 rounded-2xl bg-royal-pale p-3 pr-4">
        {cover ? (
          <img src={cover} alt="" className="h-16 w-24 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="grid h-16 w-24 shrink-0 place-items-center rounded-xl bg-white">
            <ImagePlus className="h-6 w-6 text-royal" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-[1_1_180px]">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 truncate font-extrabold text-ink">
              {name || 'Untitled trip'}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                published ? 'bg-white text-royal' : 'bg-white text-muted'
              }`}
            >
              {published ? 'Published' : 'Not published'}
            </span>
          </p>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="block truncate text-sm font-semibold text-royal hover:underline"
            >
              {url.replace(/^https?:\/\//, '')}
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={onPreview}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-royal bg-white px-4 font-semibold text-royal hover:bg-royal-pale"
        >
          {preview ? (
            <Pencil className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
          {preview ? 'Back to editing' : 'Preview'}
        </button>
      </section>
    </div>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-xl font-extrabold">{title}</h2>
      {children}
    </section>
  )
}

function Text({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">
      {label}
      <input
        className={field}
        type={type}
        value={value}
        placeholder={placeholder}
        min={type === 'number' ? 0 : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

/**
 * When joining closes (issue #182): an optional date and time on the trip's clock. After it, people joining go on the
 * waitlist; the Interested list hears JOIN_CLOSE_REMINDER_DAYS days before. A date alone closes at 11:59 PM.
 */
function JoinClosesField({
  value,
  onChange,
  zone,
  onZone,
  problem,
}: {
  value: string | null
  onChange: (value: string | null) => void
  /** The zone the time is on: the organizer's pick, the trip's own to start with. */
  zone: string
  onZone: (zone: string) => void
  problem: string | null
}) {
  const [date, time] = value ? value.split('T') : ['', '']
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Joining closes (optional)
          <input
            className={field}
            type="date"
            value={date}
            aria-invalid={problem ? true : undefined}
            onChange={(e) =>
              onChange(e.target.value ? `${e.target.value}T${time || '23:59'}` : null)
            }
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          At
          <input
            className={field}
            type="time"
            value={time}
            disabled={!date}
            onChange={(e) => onChange(`${date}T${e.target.value || '23:59'}`)}
          />
        </label>
      </div>
      {problem && <span className="text-sm font-semibold text-[#B42318]">{problem}</span>}
      {value && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Closing time zone</span>
          <Dropdown
            label="Closing time zone"
            value={zone}
            options={timeZoneOptions(zone)}
            onChange={onZone}
          />
        </div>
      )}
      <span className="text-sm text-muted">
        {value
          ? `After this, new people join the waitlist. Everyone already in keeps their spot. Your Interested list gets a reminder ${JOIN_CLOSE_REMINDER_DAYS} days before.`
          : 'Leave it empty to take sign-ups until the trip starts.'}
      </span>
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="inline-flex min-h-[44px] items-center self-start rounded-lg border border-royal px-4 text-sm font-semibold text-royal hover:bg-royal-pale"
        >
          Clear closing time
        </button>
      )}
    </div>
  )
}

/** The highlight icon picker's choices, each showing its icon. */
const HIGHLIGHT_ICON_OPTIONS = HIGHLIGHT_ICONS.map((icon) => ({
  value: icon,
  label: HIGHLIGHT_ICON_LABELS[icon],
  icon: (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
      <HighlightIconMark icon={icon} className="h-4 w-4" />
    </span>
  ),
}))

/** The way-to-pay picker's choices, each with its service's mark. */
const PAYMENT_METHOD_OPTIONS = PAYMENT_METHOD_KINDS.map((k) => ({
  value: k.kind as PaymentMethodKind,
  label: k.name,
  icon: <PaymentMethodIcon kind={k.kind} />,
}))

/**
 * Which payments each way to pay is for, kept to the payments the plan has now (issue #154): a way ticked for payment 4
 * of a plan cut to 3 payments keeps 1 to 3, and one ticked for every payment is stored as for all.
 */
function usedForNow(m: PaymentMethod, count: number): number[] | undefined {
  if (!m.usedFor) return undefined
  const kept = m.usedFor.filter((n) => n <= count)
  return kept.length === count ? undefined : kept
}

function withWays<T extends TripInput>(trip: T): T {
  return { ...trip, paymentMethods: settle(trip.paymentMethods, trip.installmentCount) }
}

/**
 * The ways to pay as they're saved: someone else's ways keep the payments picked for them (cut to the plan), and your
 * own ways are for every payment nobody else gets. With nobody else, every way is for every payment, which also
 * turns the old "Used for" ticks (issue #154) into that.
 */
function settle(methods: PaymentMethod[], count: number): PaymentMethod[] {
  const all = Array.from({ length: count }, (_, i) => i + 1)
  const others = methods.some((m) => m.payee !== undefined)
  const taken = new Set(
    methods.flatMap((m) => (m.payee !== undefined ? (usedForNow(m, count) ?? all) : []))
  )
  return methods.map((m) =>
    m.payee !== undefined
      ? forPayments(m, usedForNow(m, count) ?? all, count)
      : forPayments(m, others ? all.filter((n) => !taken.has(n)) : all, count)
  )
}

/** The first payment no way to pay is for, once the trip lists any, as "Payment 3 has no way to pay". */
function unpaid(methods: PaymentMethod[], count: number): string | null {
  if (methods.length === 0) return null
  for (let n = 1; n <= count; n++)
    if (!methods.some((m) => !usedForNow(m, count) || usedForNow(m, count)!.includes(n)))
      return `Payment ${n} has no way to pay. Add a way to pay whoever gets it.`
  return null
}

/** Everyone else who gets payments ("Aruba Resort"), in the order they were added. */
const payeesOf = (methods: PaymentMethod[]): string[] => [
  ...new Set(methods.flatMap((m) => (m.payee !== undefined ? [m.payee] : []))),
]

/** Who gets payment `n` (from 1) in the editor: someone else's name, or null for the organizer. */
function paidToNow(methods: PaymentMethod[], n: number, count: number): string | null {
  const m = methods.find(
    (x) => x.payee !== undefined && (!usedForNow(x, count) || usedForNow(x, count)!.includes(n))
  )
  return m?.payee ?? null
}

/** A way to pay for exactly these payments: left out when it's every payment. */
function forPayments(m: PaymentMethod, numbers: number[], count: number): PaymentMethod {
  const { usedFor: _old, ...rest } = m
  const kept = [...new Set(numbers)].filter((n) => n <= count).sort((a, b) => a - b)
  return kept.length === count ? rest : { ...rest, usedFor: kept }
}

/** Payment `n` goes to `payee` (null: the organizer): its ways are theirs, and no one else's. */
function setPaidTo(
  methods: PaymentMethod[],
  n: number,
  payee: string | null,
  count: number
): PaymentMethod[] {
  const all = Array.from({ length: count }, (_, i) => i + 1)
  return settle(
    methods.map((m) => {
      if (m.payee === undefined) return m
      const now = usedForNow(m, count) ?? all
      return forPayments(m, m.payee === payee ? [...now, n] : now.filter((x) => x !== n), count)
    }),
    count
  )
}

/** Unticking "Some payments are paid a different way": everyone else's ways go, and every payment comes to you. */
const allToYou = (methods: PaymentMethod[]): PaymentMethod[] =>
  methods
    .filter((m) => m.payee === undefined)
    .map((m) => {
      const { usedFor: _u, ...rest } = m
      return rest
    })

/**
 * What's wrong with who gets each payment, if anything: someone else needs a name and a payment, and your own ways
 * need a payment to be for.
 */
function paidToProblem(methods: PaymentMethod[], count: number): string | null {
  const others = payeesOf(methods)
  if (others.some((p) => !p.trim())) return 'Name who gets these payments, like “Aruba Resort”.'
  for (const p of others)
    if (
      !Array.from({ length: count }, (_, i) => i + 1).some(
        (n) => paidToNow(methods, n, count) === p
      )
    )
      return `No payment goes to ${p}. Tap a payment under ${p}, or remove them.`
  const yours = methods.filter((m) => m.payee === undefined)
  if (
    yours.length > 0 &&
    others.length > 0 &&
    !Array.from({ length: count }, (_, i) => i + 1).some(
      (n) => paidToNow(methods, n, count) === null
    )
  )
    return 'No payment goes to you. Tap a payment under Paid to you, or remove your ways to pay.'
  return null
}

/** What's missing from a way to pay, if anything: a fixed kind needs its handle, a custom one its name. */
function methodProblem(m: PaymentMethod): string | null {
  if (m.kind === 'custom') return m.label.trim() ? null : 'Give it a name, like “Pay in person”.'
  return m.handle.trim() ? null : 'Add where to send it.'
}

const outlinedButton =
  'inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale'
const wayIconButton =
  'grid h-11 w-11 shrink-0 place-items-center rounded-lg text-royal hover:bg-royal-pale'

/** What the editor's dialog is open on: a way to pay (new or one of the list), or who gets some payments. */
type WayEdit =
  | { kind: 'way'; index: number | null; payee: string | null }
  | { kind: 'payee'; name: string | null }

/**
 * The ways guests can pay (owner's decision, 2026-10-24): fixed kinds Travel HQ knows by name, each with its handle,
 * and free-form ones ("Pay in person"), each with an optional note for guests paying that way. One line per way, edited
 * in a dialog (owner's pick "A", 2026-12-17). Once "Some payments are paid a different way" is ticked the ways group
 * under who gets them, you first, and each group says which payments it gets (owner's pick "E2"): tapping Payment 2
 * under the resort takes it from you. The payment plan stays just the plan.
 */
function PaymentMethodsEditor({
  methods,
  onChange,
  count,
  grouped,
  tick,
}: {
  methods: PaymentMethod[]
  onChange: (methods: PaymentMethod[]) => void
  count: number
  /** "Some payments are paid a different way" is ticked. */
  grouped: boolean
  /** That tick, when the trip can show it: at the top once ticked, at the bottom until then. */
  tick: ReactNode
}) {
  const [editing, setEditing] = useState<WayEdit | null>(null)
  const change = (next: PaymentMethod[]) => onChange(settle(next, count))
  const all = Array.from({ length: count }, (_, i) => i + 1)
  const numbersFor = (payee: string | null) =>
    all.filter((n) => paidToNow(methods, n, count) === payee)
  const others = payeesOf(methods)
  const missing = unpaid(settle(methods, count), count)
  const problem = grouped ? paidToProblem(methods, count) : null

  const row = (m: PaymentMethod, i: number) => {
    const name = paymentMethodName(m)
    const bad = methodProblem(m)
    return (
      <li key={i} className="flex items-start gap-3 border-t border-rule py-3 first:border-t-0">
        <PaymentMethodIcon kind={m.kind} className="mt-0.5 h-9 w-9 rounded-lg" />
        <div className="min-w-0 flex-1 break-words">
          <p className="font-semibold text-ink">
            {name}
            {m.handle.trim() && <span> · {m.handle}</span>}
          </p>
          {m.note && <p className="whitespace-pre-line text-sm text-muted">{m.note}</p>}
          {bad && <p className="text-sm font-semibold text-[#B42318]">{bad}</p>}
        </div>
        <button
          type="button"
          onClick={() => setEditing({ kind: 'way', index: i, payee: m.payee ?? null })}
          aria-label={`Edit ${name}`}
          className={`${outlinedButton} shrink-0 px-3 sm:px-4`}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Edit</span>
        </button>
        <button
          type="button"
          onClick={() => change(methods.filter((_, j) => j !== i))}
          aria-label={`Remove ${name}`}
          className={`${wayIconButton} border border-royal`}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </li>
    )
  }
  const addButton = (payee: string | null, label: string) =>
    methods.length < 8 && (
      <button
        type="button"
        onClick={() => setEditing({ kind: 'way', index: null, payee })}
        className={outlinedButton}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {label}
      </button>
    )
  const list = (payee: string | null) => {
    const rows = methods.flatMap((m, i) => ((m.payee ?? null) === payee ? [row(m, i)] : []))
    return rows.length > 0 && <ul className="flex flex-col">{rows}</ul>
  }
  /** Payment 1, 2 and 3 under a group: the ones it gets are filled, and tapping another brings it here. */
  const picks = (payee: string | null) => (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Payments paid this way">
      {all.map((n) => {
        const on = paidToNow(methods, n, count) === payee
        return (
          <button
            key={n}
            type="button"
            aria-pressed={on}
            // Tapping one it has already gives it back to you; yours stay until another group takes them.
            onClick={() =>
              on
                ? payee !== null && change(setPaidTo(methods, n, null, count))
                : change(setPaidTo(methods, n, payee, count))
            }
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border-[1.5px] border-royal px-4 text-sm font-semibold ${
              on ? 'bg-royal text-white' : 'bg-white text-royal hover:bg-royal-pale'
            }`}
          >
            {on && <Check className="h-4 w-4" aria-hidden="true" />}
            Payment {n}
          </button>
        )
      })}
    </div>
  )
  const groupHead = (title: string, initials: string, mine: boolean, actions?: ReactNode) => (
    <div className="flex items-center gap-3">
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${
          mine ? 'bg-marigold text-ink' : 'bg-royal-pale text-royal'
        }`}
        aria-hidden="true"
      >
        {initials}
      </span>
      <h3 className="min-w-0 flex-1 break-words font-display text-lg font-bold">{title}</h3>
      {actions}
    </div>
  )

  const dialog =
    editing?.kind === 'way' ? (
      <WayDialog
        way={editing.index === null ? null : methods[editing.index]}
        onClose={() => setEditing(null)}
        onSave={(m) => {
          setEditing(null)
          if (editing.index !== null)
            return change(methods.map((x, j) => (j === editing.index ? m : x)))
          const payee = editing.payee
          change([
            ...methods,
            payee === null ? m : forPayments({ ...m, payee }, numbersFor(payee), count),
          ])
        }}
      />
    ) : editing?.kind === 'payee' ? (
      <PayeeDialog
        name={editing.name}
        taken={others.filter((p) => p !== editing.name)}
        onClose={() => setEditing(null)}
        onSave={(name, first) => {
          setEditing(null)
          if (editing.name !== null)
            return onChange(
              methods.map((m) => (m.payee === editing.name ? { ...m, payee: name } : m))
            )
          // Someone new comes with their first way to pay, and no payments until one is tapped under them.
          change([...methods, { ...first!, payee: name, usedFor: [] }])
        }}
      />
    ) : null

  if (!grouped)
    return (
      <div className="flex flex-col gap-3">
        <span className="text-sm font-semibold">Guest payment options</span>
        {methods.length === 0 && (
          <p className="text-sm text-muted">
            Add each way you take money. Guests pick one when they tell you they’ve paid.
          </p>
        )}
        {list(null)}
        {missing && <span className="text-sm font-semibold text-[#B42318]">{missing}</span>}
        {addButton(null, 'Add a way to pay')}
        {tick}
        {dialog}
      </div>
    )

  return (
    <div className="flex flex-col gap-3">
      {tick}
      {(missing || problem) && (
        <p role="alert" className="text-sm font-semibold text-[#B42318]">
          {problem ?? missing}
        </p>
      )}
      <div className="mt-2 flex flex-col gap-2">
        {groupHead('Paid to you', 'You', true)}
        {picks(null)}
      </div>
      {list(null)}
      {addButton(null, 'Add a way to pay you')}
      {others.map((p) => {
        const name = p.trim() || 'Someone else'
        return (
          <div key={p} className="mt-4 flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              {groupHead(
                `Paid to ${name}`,
                initialsOf(name),
                false,
                <>
                  <button
                    type="button"
                    onClick={() => setEditing({ kind: 'payee', name: p })}
                    aria-label={`Rename ${name}`}
                    className={wayIconButton}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => change(methods.filter((m) => m.payee !== p))}
                    aria-label={`Remove ${name}`}
                    className={wayIconButton}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
              {picks(p)}
              <p className="text-sm text-muted">
                Guests still press “I’ve paid”, and you confirm it.
              </p>
            </div>
            {list(p)}
            {addButton(p, `Add a way to pay ${name}`)}
          </div>
        )
      })}
      {methods.length < 8 && (
        <button
          type="button"
          onClick={() => setEditing({ kind: 'payee', name: null })}
          className={`${outlinedButton} mt-2`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add someone else who gets paid
        </button>
      )}
      {dialog}
    </div>
  )
}

/** "AR" for Aruba Resort, "J" for Jen. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0]?.[0] ?? '?')).toUpperCase()
}

/** The fields of one way to pay, in a dialog or with the name of who gets it. */
function WayFields({
  way,
  onChange,
  tried,
}: {
  way: PaymentMethod
  onChange: (m: PaymentMethod) => void
  tried: boolean
}) {
  const kind = PAYMENT_METHOD_KINDS.find((k) => k.kind === way.kind)!
  const problem = tried ? methodProblem(way) : null
  return (
    <>
      <Dropdown<PaymentMethodKind>
        label="Way to pay"
        value={way.kind}
        options={PAYMENT_METHOD_OPTIONS}
        onChange={(k) => onChange({ ...way, kind: k, label: '' })}
      />
      {way.kind === 'custom' && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Name
          <input
            className={`${field} font-normal`}
            value={way.label}
            maxLength={40}
            placeholder="Like “Pay in person”"
            onChange={(e) => onChange({ ...way, label: e.target.value })}
          />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {way.kind === 'custom' ? 'How to pay' : 'Where to send it'}
        <input
          className={`${field} font-normal`}
          value={way.handle}
          maxLength={120}
          placeholder={kind.handle}
          onChange={(e) => onChange({ ...way, handle: e.target.value })}
        />
      </label>
      {problem && <span className="text-sm font-semibold text-[#B42318]">{problem}</span>}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Note for guests who pay this way (optional)
        <textarea
          className={`${field} min-h-[88px] font-normal`}
          value={way.note ?? ''}
          maxLength={1000}
          placeholder="Put your name and the trip in the memo."
          onChange={(e) => {
            const { note: _n, ...rest } = way
            onChange(e.target.value ? { ...way, note: e.target.value } : rest)
          }}
        />
      </label>
    </>
  )
}

function DialogButtons({ onClose, label }: { onClose: () => void; label: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" onClick={onClose} className={outlinedButton}>
        Cancel
      </button>
      <button
        type="submit"
        className="inline-flex min-h-[44px] items-center rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark"
      >
        {label}
      </button>
    </div>
  )
}

/** Adding or editing one way to pay. Nothing changes on the page until Save. */
function WayDialog({
  way,
  onClose,
  onSave,
}: {
  way: PaymentMethod | null
  onClose: () => void
  onSave: (m: PaymentMethod) => void
}) {
  const [draft, setDraft] = useState<PaymentMethod>(way ?? { kind: 'zelle', label: '', handle: '' })
  const [tried, setTried] = useState(false)
  return (
    <Dialog title={way ? `Edit ${paymentMethodName(way)}` : 'Add a way to pay'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          if (!methodProblem(draft)) onSave(draft)
        }}
      >
        <WayFields way={draft} onChange={setDraft} tried={tried} />
        <DialogButtons onClose={onClose} label={way ? 'Save' : 'Add'} />
      </form>
    </Dialog>
  )
}

/** Naming who gets some payments: a new one comes with their first way to pay; renaming is the name alone. */
function PayeeDialog({
  name,
  taken,
  onClose,
  onSave,
}: {
  name: string | null
  taken: string[]
  onClose: () => void
  onSave: (name: string, first: PaymentMethod | null) => void
}) {
  const [draft, setDraft] = useState(name ?? '')
  const [way, setWay] = useState<PaymentMethod>({ kind: 'custom', label: '', handle: '' })
  const [tried, setTried] = useState(false)
  const nameProblem = !draft.trim()
    ? 'Name who gets these payments, like “Aruba Resort”.'
    : taken.some((p) => p.trim().toLowerCase() === draft.trim().toLowerCase())
      ? 'Already added. Give each one its own name.'
      : null
  return (
    <Dialog title={name === null ? 'Add someone else who gets paid' : 'Rename'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          if (nameProblem || (name === null && methodProblem(way))) return
          onSave(draft.trim(), name === null ? way : null)
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Who gets these payments
          <input
            className={`${field} font-normal`}
            value={draft}
            maxLength={60}
            placeholder="Like “Aruba Resort”"
            onChange={(e) => setDraft(e.target.value)}
          />
          {tried && nameProblem && (
            <span className="font-semibold text-[#B42318]">{nameProblem}</span>
          )}
        </label>
        {name === null && (
          <>
            <p className="text-sm text-muted">
              How guests pay them. You pick which payments go to them next.
            </p>
            <WayFields way={way} onChange={setWay} tried={tried} />
          </>
        )}
        <DialogButtons onClose={onClose} label={name === null ? 'Add' : 'Save'} />
      </form>
    </Dialog>
  )
}

/**
 * "Suggest other refund terms": organizers who need terms we don't offer say what they want, so we learn what to add
 * (owner's decision, 2026-10-26). It goes to the Travel HQ team; the Admin toolbox lists them.
 */
function SuggestTerms({ tripId }: { tripId?: string }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const problem = text.trim() ? null : 'Say what terms you need.'
  async function send(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (problem || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.addRequest({ kind: 'refund_terms', tripId, text: text.trim() })
      setOpen(false)
      setText('')
      setTried(false)
      toast({ text: 'Thanks. We read every suggestion.' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That didn’t send. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[44px] items-center self-start rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale"
      >
        Suggest other refund terms
      </button>
      {open && (
        <Dialog title="Suggest other refund terms" onClose={() => setOpen(false)}>
          <form onSubmit={send} noValidate className="flex flex-col gap-4">
            {error && (
              <p role="alert" className="font-semibold text-[#B42318]">
                {error}
              </p>
            )}
            <p className="text-body">
              Tell us the refund terms your trip needs. We’ll use it to decide which to add.
            </p>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              The terms you need
              <textarea
                className={`${field} min-h-[120px] font-normal`}
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                placeholder="For example: a full refund until 60 days before the trip."
                aria-invalid={Boolean(tried && problem)}
              />
              {tried && problem && <span className="font-semibold text-[#B42318]">{problem}</span>}
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[44px] items-center self-start rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60"
            >
              Send suggestion
            </button>
          </form>
        </Dialog>
      )}
    </>
  )
}

/**
 * Whether the trip collects payments (issue #153; owner's decisions, 2026-12-07). No: Travel HQ runs the crew (who's
 * in, key dates, reminders, announcements) and leaves out Pricing, Payments and everything about money. Fixed once a
 * guest has joined.
 */
function CollectsPaymentsQuestion({
  value,
  locked,
  onChange,
}: {
  value: boolean
  locked: boolean
  onChange: (v: boolean) => void
}) {
  const choices = [
    {
      v: true,
      label: 'Yes',
      hint: 'Guests pay you (or whoever you say), and you track who’s paid.',
    },
    {
      v: false,
      label: 'No',
      hint: 'Use Travel HQ to run the crew: who’s in, key dates, reminders and announcements. No money in the app.',
    },
  ]
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-1 font-semibold">Are you collecting payments in Travel HQ?</legend>
      {locked && (
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-ink">
          Guests have joined, so this can’t change now.
        </p>
      )}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {choices.map((c) => (
          <label
            key={c.label}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 ${
              value === c.v ? 'border-royal bg-royal-pale' : 'border-rule'
            }`}
          >
            <input
              type="radio"
              name="collectsPayments"
              checked={value === c.v}
              disabled={locked}
              onChange={() => onChange(c.v)}
              className="mt-1 h-4 w-4 accent-royal"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{c.label}</span>
              <span className="text-sm text-muted">{c.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <span className="text-sm text-muted">
        With No, the Pricing and Payments steps are left out. You can change this until the first
        guest joins.
      </span>
    </fieldset>
  )
}

/**
 * The agreement guests sign, read-only: Travel HQ writes it and fills in the trip's saved facts, and organizers
 * can't edit it. A new trip has nothing saved to fill it with yet.
 */
function AgreementButton({ tripId }: { tripId?: string }) {
  const [agreement, setAgreement] = useState<AgreementPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const admin = useAdminView()
  const open = () => {
    if (!tripId) return
    setError(null)
    api
      .getAgreement(tripId, admin)
      .then(setAgreement)
      .catch(() => setError('The agreement could not be loaded.'))
  }
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={open}
        disabled={!tripId}
        className="inline-flex min-h-[44px] items-center self-start rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale disabled:opacity-50"
      >
        Preview the guest agreement
      </button>
      <span className="text-sm text-muted">
        {tripId
          ? 'Travel HQ writes it from the trip’s saved details. You can’t edit it, and guests who already signed keep the version they signed.'
          : 'Save the trip first: the agreement is filled in from its saved details.'}
      </span>
      {error && (
        <p role="alert" className="text-sm font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      {agreement && (
        <Dialog title="The guest agreement" onClose={() => setAgreement(null)}>
          <p className="mb-3 text-sm text-muted">
            As guests see it today, filled in from the saved trip.
          </p>
          <div className="whitespace-pre-line rounded-xl bg-ground p-4 text-[15px] text-body">
            {agreement.text}
          </div>
        </Dialog>
      )}
    </div>
  )
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  hint: ReactNode
  disabled?: boolean
}) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? '' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        className="mt-1 h-5 w-5 shrink-0 accent-royal"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-muted">{hint}</span>
      </span>
    </label>
  )
}

function Reorder({
  index,
  length,
  name,
  onMove,
  onRemove,
}: {
  index: number
  length: number
  name: string
  onMove: (to: number) => void
  onRemove: () => void
}) {
  return (
    <div className="ml-auto flex shrink-0">
      <button
        type="button"
        className={wayIconButton}
        aria-label={`Move ${name} up`}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={wayIconButton}
        aria-label={`Move ${name} down`}
        disabled={index === length - 1}
        onClick={() => onMove(index + 1)}
      >
        <ArrowDown className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={wayIconButton}
        aria-label={`Remove ${name}`}
        onClick={onRemove}
      >
        <Trash2 className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  )
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl border border-royal px-4 font-semibold text-royal"
    >
      <Plus className="h-5 w-5" aria-hidden="true" />
      {children}
    </button>
  )
}

/** Rooms and prices hang off a saved trip, so a new one is created first. */
function NeedsTrip() {
  return (
    <p className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
      Create the trip first (the Create trip button at the top), then come back to this step.
    </p>
  )
}

/** Copies the guest link, to paste into the crew's text thread; says so for a moment after. */
function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Some browsers refuse the clipboard; the link is right there to select by hand.
    }
  }
  return (
    <button type="button" onClick={copy} className={outlineButton} aria-live="polite">
      {copied ? (
        <Check className="mr-2 h-4 w-4" aria-hidden="true" />
      ) : (
        <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
      )}
      {copied ? 'Copied' : 'Copy link'}
    </button>
  )
}
