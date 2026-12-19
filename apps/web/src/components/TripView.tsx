import { roomsPricedApart, type PublicTrip, type TripItinerary, type TripSection } from '@cc/types'
import { RoomCard } from '@/components/RoomCard'
import { CalendarDays, MapPin } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { defaultSignupNote } from '@/lib/signups'
import { dateRange, installmentLine, money, shortDate } from '@/lib/format'
import { HighlightIcon } from './HighlightIcon'
import { Logo } from './Logo'
import { TileArt } from './TileArt'
import { AccountMenu } from './AccountMenu'
import { Dialog } from './Dialog'
import { PhotoGallery } from './PhotoGallery'
import { SampleTripBadge } from './SampleTripBadge'
import { TripSectionView } from './TripSectionView'
import { ItineraryView } from './ItineraryView'
import { RichText } from './RichText'
import { AddOnsList } from './AddOnsList'

const h2 = 'text-[26px] font-extrabold'

/**
 * The guest-facing trip page. Also rendered as the organizer's live preview. For a signed-in guest who already joined
 * (`mine`), the side column is their own place on the trip instead of the price and "Want in?", and the
 * announcements come first: at the top of that column on a phone, above "The trip" on a wide screen (owner's
 * decisions, 2026-10-29). The two columns sit side by side from 948px wide (320 + 28 + 560, plus the page's padding).
 */
export function TripView({
  trip,
  preview = false,
  mine,
  questions,
  interest,
  sections = trip.sections,
  itinerary = trip.itinerary,
  floorPlan,
  youreIn,
  myRoom,
  gift,
  notes,
  addOns,
}: {
  trip: PublicTrip
  preview?: boolean
  mine?: { place: ReactNode; announcements: ReactNode }
  /** The trip's Questions (issue #13), last on the page (owner's decision, 2026-10-30). */
  questions?: ReactNode
  /** A save the date's "I'm interested" tile for the signed-in person (issue #47); the preview shows it inert. */
  interest?: ReactNode
  /**
   * The organizer's sections to show (issue #85): the trip's public ones unless given. An accepted guest's page gives
   * every section, those for accepted guests only included (JoinView.sections).
   */
  sections?: TripSection[]
  /** The itinerary to show (issue #174): the trip's public one unless given (JoinView.itinerary for accepted guests). */
  itinerary?: TripItinerary | null
  /**
   * The shared floor plan's button, under Rooms, for everyone: with names for accepted guests when the organizer
   * shared them, with none for anyone else (owner's decision, 2026-11-28: the same place and button for both).
   */
  floorPlan?: ReactNode
  /** First under Rooms: which room the guest is in on the shared plan (owner's decision, 2026-11-28). */
  youreIn?: ReactNode
  /** Under Rooms, for an organizer going on their own trip: their room, and picking or changing it. */
  myRoom?: ReactNode
  /**
   * Opened from a gift link not yet claimed (issue #124): their spot is paid for, so this replaces the price and
   * "Want in?", and no payment words show.
   */
  gift?: ReactNode
  /** Notes for the trip's gifted guests (owner's decisions, 2026-12-06), after Key dates, for the guests writing them. */
  notes?: ReactNode
  /**
   * The add-ons section (issue #14): the trip's list unless given; a signed-in guest's page gives theirs with Add
   * buttons, and null hides it (a gifted guest sees no prices).
   */
  addOns?: ReactNode
}) {
  const cover = trip.photos[0]
  // Once sign-ups close, nobody is still joining (issue #88).
  const going = trip.ended
    ? `${trip.goingCount} went`
    : trip.signupsClosed
      ? `${trip.goingCount} going`
      : `${trip.goingCount} going · ${trip.interestedCount} joining`
  // A full trip keeps taking sign-ups onto its waitlist, where nobody is asked to send money.
  const full = trip.waitlisting
  // Rooms priced apart (issue #30): the trip shows its cheapest room's price, "From $X".
  const apart = trip.collectsPayments && roomsPricedApart(trip.rooms, trip.costPerPersonCents)
  const cheapest = apart
    ? [...trip.rooms].sort((a, b) => a.priceCents - b.priceCents)[0]
    : undefined
  // A deposit: the organizer set a first payment different from the rest ("Deposit first").
  const plan = cheapest?.paymentPlan ?? trip.paymentPlan
  const deposit = plan.length > 1 && plan[0].amountCents !== plan[1].amountCents
  const keptDeposit = deposit && trip.refundPolicy === 'first_payment_kept'

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Logo />
        {!preview && <AccountMenu />}
      </header>

      <section className="mx-auto max-w-[1120px] px-5">
        <div className="overflow-hidden rounded-[20px] bg-placeholder">
          <div className="relative h-56 sm:h-80">
            {trip.isSample && <SampleTripBadge className="absolute left-4 top-4 z-10" />}
            {cover && (
              <img
                src={cover.url}
                alt={cover.caption || trip.name}
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <div className="flex flex-col gap-2.5 bg-ink p-7 text-white">
            <div className="flex flex-wrap gap-2 text-[13px] font-semibold">
              <span className="rounded-full bg-marigold px-2.5 py-1 text-ink">
                Hosted by {trip.organizerName}
              </span>
              <span className="rounded-full bg-white px-2.5 py-1 text-ink">{going}</span>
            </div>
            <h1 className="text-[clamp(34px,6vw,60px)] font-extrabold leading-[1.02] tracking-tight">
              {trip.name}
            </h1>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[#DCE6EC]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-[18px] w-[18px]" aria-hidden="true" />
                {trip.destination}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-[18px] w-[18px]" aria-hidden="true" />
                {dateRange(trip.startDate, trip.endDate)}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-[1120px] flex-row-reverse flex-wrap items-start gap-7 px-5 pb-12 pt-7">
        {/* A guest's own column can be taller than the screen, so it scrolls with the page. */}
        <aside
          className={`flex min-w-0 flex-[1_1_320px] flex-col gap-4 ${mine ? '' : 'lg:sticky lg:top-4'}`}
        >
          {mine ? (
            <>
              <div className="flex flex-col gap-4 min-[948px]:hidden">{mine.announcements}</div>
              {mine.place}
            </>
          ) : trip.signupsClosed ? (
            // Sign-ups close for good on the trip's first day (issue #88): one card says so, in place of the price.
            <div className="flex flex-col gap-2 rounded-2xl bg-white p-6 shadow-card">
              <h2 className="font-display text-[28px] font-extrabold leading-tight">
                Sign-ups are closed
              </h2>
              <p className="text-[15px] text-body">
                {trip.ended
                  ? `This trip ran ${dateRange(trip.startDate, trip.endDate)}.`
                  : `This trip started ${shortDate(trip.startDate)}.`}
              </p>
            </div>
          ) : gift ? (
            gift
          ) : !trip.collectsPayments ? (
            // A trip that doesn't collect payments (issue #153): no price, and never the word "free", since guests may
            // still pay their own way. The organizer says what costs what in their own words.
            <>
              <div className="flex flex-col gap-2 rounded-2xl bg-white p-6 shadow-card">
                <div className="text-sm font-semibold text-muted">How to join</div>
                <p className="text-[15px] text-body">
                  {trip.joinMode === 'first_come'
                    ? 'Tap “I want to join” and fill in your details. The first to join get the spots.'
                    : `Tap “I want to join” and fill in your details. ${trip.organizerName} accepts the crew.`}
                </p>
              </div>
              {trip.saveTheDate ? (
                (interest ?? <SaveTheDateTile trip={trip} onList={false} preview />)
              ) : (
                <WantInTile trip={trip} preview={preview} full={full} />
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col gap-3.5 rounded-2xl bg-white p-6 shadow-card">
                <div className="text-sm font-semibold text-muted">Cost per person</div>
                <div className="font-display text-[44px] font-extrabold leading-none">
                  {apart && <span className="text-2xl">From </span>}
                  {money(cheapest?.priceCents ?? trip.costPerPersonCents)}
                </div>
                <p className="text-[15px] text-body">
                  {apart && 'Each room has its own price; you pick yours when you join. '}
                  {installmentLine(plan)}
                  {trip.joinMode === 'accept_first'
                    ? ' You pay once you’re accepted.'
                    : deposit
                      ? ` Your deposit saves your spot${keptDeposit ? ' and isn’t refundable' : ''}.`
                      : ' Your first payment saves your spot.'}
                </p>
                <p className="rounded-[10px] bg-royal-pale px-3 py-2.5 text-sm text-body">
                  {trip.joinMode === 'first_come'
                    ? `Sign the trip agreement and pay ${trip.organizerName}. Spots go first come, first served, in the order payments are confirmed. If the trip fills first, ${trip.organizerName} refunds you in full.`
                    : trip.joinMode === 'pay_first'
                      ? `Sign the trip agreement and pay ${trip.organizerName}, who then accepts the crew. If you’re not accepted, ${trip.organizerName} refunds you in full.`
                      : `Sign the trip agreement, and ${trip.organizerName} accepts the crew. Once you’re accepted, you’ll see how to pay.`}
                </p>
              </div>
              {trip.saveTheDate ? (
                (interest ?? <SaveTheDateTile trip={trip} onList={false} preview />)
              ) : (
                <WantInTile trip={trip} preview={preview} full={full} />
              )}
            </>
          )}
        </aside>

        <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-8">
          {mine && (
            <div className="flex flex-col gap-4 max-[947px]:hidden">{mine.announcements}</div>
          )}
          {trip.description && (
            <section className="flex flex-col gap-2.5">
              <h2 className={h2}>The trip</h2>
              <RichText text={trip.description} className="max-w-[62ch] text-[17px] text-body" />
            </section>
          )}

          {trip.photos.length > 1 && (
            <PhotoGallery title={trip.galleryTitle} photos={trip.photos} />
          )}

          {trip.highlights.length > 0 && (
            <section className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
              {trip.highlights.map((h, i) => (
                <div key={i} className="flex flex-col gap-1.5 rounded-[14px] bg-white p-[18px]">
                  <HighlightIcon icon={h.icon} className="h-6 w-6 text-royal" />
                  <div className="font-semibold">{h.title}</div>
                  {h.detail && <div className="text-sm text-muted">{h.detail}</div>}
                </div>
              ))}
            </section>
          )}

          {/* Who's going, then Key dates, right after the highlights, for everyone (owner's decision, 2026-12-06). */}
          {trip.guestNames && trip.guestNames.length > 0 && (
            <section className="flex flex-col gap-3.5">
              <h2 className={h2}>Who&apos;s going</h2>
              <ul className="flex flex-wrap gap-2.5">
                {trip.guestNames.map((name) => (
                  <li
                    key={name}
                    className="flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-3.5"
                  >
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-royal-pale text-[13px] font-semibold text-royal"
                      aria-hidden="true"
                    >
                      {initials(name)}
                    </span>
                    <span className="text-[15px] font-medium">{name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {trip.keyDates.length > 0 && (
            <section className="flex flex-col gap-3.5">
              <h2 className={h2}>Key dates</h2>
              <ol className="rounded-[14px] bg-white">
                {trip.keyDates.map((d, i) => (
                  <li
                    key={i}
                    className="flex gap-4 border-b border-rule px-[18px] py-4 last:border-b-0"
                  >
                    <span className="w-[84px] shrink-0 font-semibold text-royal">
                      {shortDate(d.date)}
                    </span>
                    <span>{d.label}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {itinerary && <ItineraryView itinerary={itinerary} startDate={trip.startDate} />}
          {notes}

          {sections.map((s, i) => (
            <TripSectionView key={i} section={s} />
          ))}

          {((trip.options.roomChoice && trip.rooms.length > 0) || floorPlan) && (
            <section className="flex flex-col gap-3.5">
              <h2 className={h2}>Rooms</h2>
              {youreIn}
              {trip.options.roomChoice && trip.rooms.length > 0 && myRoom}
              {trip.options.roomChoice && trip.rooms.length > 0 && (
                <>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
                    {trip.rooms.map((r) => (
                      <RoomCard key={r.id} room={r} price={apart ? r.priceCents : undefined} />
                    ))}
                  </div>
                  {!myRoom && !youreIn && (
                    <p className="text-sm text-muted">You pick your room when you join.</p>
                  )}
                </>
              )}
              {floorPlan}
            </section>
          )}

          {addOns === undefined
            ? trip.addOns.length > 0 && (
                <AddOnsList
                  addOns={trip.addOns}
                  footer={
                    <p className="text-sm text-muted">
                      Pick them when you join, or later on your trip page.
                    </p>
                  }
                />
              )
            : addOns}

          {questions}
        </main>
      </div>

      <footer className="mx-auto flex max-w-[1120px] flex-wrap justify-between gap-3 px-5 pb-10 text-sm text-muted">
        <span>
          Planned with <strong className="text-ink">Travel HQ</strong>
        </span>
        <span className="flex gap-4">
          <Link to="/privacy" className="font-semibold hover:text-royal">
            Privacy
          </Link>
          <span>Get your trip out the group chat.</span>
        </span>
      </footer>
    </div>
  )
}

function initials(name: string) {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .replace('.', '')
}

/**
 * "I want to join": opens the join page, where guests sign in, sign the agreement and see how to pay. Inert in the
 * organizer's preview. On a full trip it leads to the waitlist, and back to their place for guests who joined. On a
 * sample trip on the live site it says it's a sample instead (owner's decision, 2026-11-28).
 */
function JoinLink({
  trip,
  preview,
  full,
  className,
  children,
}: {
  trip: PublicTrip
  preview: boolean
  full: boolean
  className: string
  children: ReactNode
}) {
  const [sample, setSample] = useState(false)
  if (preview)
    return (
      <span aria-disabled="true" title="Guests open the join page from here" className={className}>
        {children}
      </span>
    )
  if (trip.sampleJoinOff)
    return (
      <>
        <button type="button" onClick={() => setSample(true)} className={className}>
          {children}
        </button>
        {/* On the page body, so the tile's colour and stacking don't reach it. */}
        {sample &&
          createPortal(
            <Dialog title="This is a sample trip" onClose={() => setSample(false)}>
              <p className="text-[15px] text-body">
                {trip.name} shows what a trip page looks like on Travel HQ. It isn’t a real trip, so
                nobody can join it.
              </p>
              <button
                type="button"
                onClick={() => setSample(false)}
                className="mt-5 inline-flex min-h-[44px] items-center justify-center self-end rounded-lg bg-royal px-5 font-semibold text-white hover:bg-royal-dark"
              >
                Got it
              </button>
            </Dialog>,
            document.body
          )}
      </>
    )
  return (
    <Link to={`/t/${trip.slug}/join`} className={className}>
      {full ? 'Join the waitlist' : children}
    </Link>
  )
}

/** The right-hand tile that invites people in and opens the join page. */
function WantInTile({
  trip,
  preview,
  full,
}: {
  trip: PublicTrip
  preview: boolean
  full: boolean
}) {
  const spotsLeft = trip.maxGuests ? Math.max(0, trip.maxGuests - trip.spotsTaken) : null
  const faces = (trip.guestNames ?? []).slice(0, 4)
  return (
    <div className="relative overflow-hidden rounded-2xl bg-royal p-6 text-white shadow-card">
      <TileArt />
      <div className="relative flex flex-col gap-3">
        {/* Clear of the tile's art, as on Save the date: a long heading wraps instead of running under it. */}
        <h2 className="pr-16 font-display text-[28px] font-extrabold leading-tight">
          {full ? 'Join the waitlist' : 'Want in?'}
        </h2>
        <p className="max-w-[22ch] whitespace-pre-line text-[15px] text-white/85">
          {full
            ? `${trip.joinClosed && trip.joinCloses ? `Joining closed ${trip.joinCloses}.` : 'Every spot is spoken for.'} Join the waitlist and ${trip.organizerName} will text you if one opens.${trip.collectsPayments ? ' You pay nothing until then.' : ''}`
            : trip.options.signupNote.trim() ||
              defaultSignupNote(trip.organizerName, trip.joinMode, trip.collectsPayments)}
        </p>
        {/* Once joining has closed (issue #182), spots left would read as an invitation, so they're not shown. */}
        {!trip.joinClosed && (faces.length > 0 || spotsLeft !== null) && (
          <div className="flex items-center gap-3">
            {faces.length > 0 && (
              <span className="flex">
                {faces.map((n, i) => (
                  <span
                    key={n + i}
                    className="-ml-2 grid h-9 w-9 place-items-center rounded-full border-2 border-royal bg-marigold text-xs font-bold text-ink first:ml-0"
                  >
                    {initials(n)}
                  </span>
                ))}
              </span>
            )}
            <span className="text-sm font-semibold">
              {spotsLeft !== null
                ? `${spotsLeft} of ${trip.maxGuests} spots left`
                : `${trip.goingCount} going`}
            </span>
          </div>
        )}
        <JoinLink
          trip={trip}
          preview={preview}
          full={full}
          className="mt-1 flex min-h-[50px] items-center justify-center rounded-xl bg-marigold px-5 text-[17px] font-semibold text-ink hover:brightness-95"
        >
          I want to join
        </JoinLink>
        {/* The organizer's closing time (issue #182), while joining is still open. */}
        {trip.joinCloses && !trip.joinClosed && (
          <p className="text-center text-sm font-semibold">Joining closes {trip.joinCloses}</p>
        )}
      </div>
    </div>
  )
}

/**
 * A save the date's tile (issue #47; owner's decisions, 2026-10-31): "I'm interested" in place of "I want to join",
 * and once they're on the list, "You're on the list" with a way off it. Inert in the organizer's preview.
 */
export function SaveTheDateTile({
  trip,
  onList,
  preview = false,
  busy = false,
  error,
  onInterested,
  onLeave,
}: {
  trip: PublicTrip
  onList: boolean
  preview?: boolean
  busy?: boolean
  /** What went wrong taking them off the list. */
  error?: string | null
  onInterested?: () => void
  onLeave?: () => void
}) {
  const main =
    'mt-1 flex min-h-[50px] items-center justify-center rounded-xl bg-marigold px-5 text-[17px] font-semibold text-ink hover:brightness-95 disabled:opacity-60'
  return (
    <div className="relative overflow-hidden rounded-2xl bg-royal p-6 text-white shadow-card">
      <TileArt />
      <div className="relative flex flex-col gap-3">
        {error && (
          <p role="alert" className="font-semibold">
            {error}
          </p>
        )}
        {/* Clear of the art at the top right, which the longer heading would run into. */}
        <h2 className="pr-16 font-display text-[28px] font-extrabold leading-tight">
          {onList ? 'You’re on the list' : 'Save the date'}
        </h2>
        <p className="max-w-[22ch] text-[15px] text-white/85">
          {onList
            ? `${trip.organizerName} will let you know when sign-ups open.`
            : `Sign-ups aren’t open yet. Say you’re interested and ${trip.organizerName} will let you know when they are.`}
        </p>
        {preview ? (
          <span aria-disabled="true" title="Guests say they’re interested here" className={main}>
            I’m interested
          </span>
        ) : onList ? (
          <button
            type="button"
            disabled={busy}
            onClick={onLeave}
            className="mt-1 flex min-h-[44px] items-center justify-center rounded-xl border border-white px-5 text-[15px] font-semibold text-white hover:bg-white/10 disabled:opacity-60"
          >
            Take me off the list
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={onInterested} className={main}>
            I’m interested
          </button>
        )}
      </div>
    </div>
  )
}
