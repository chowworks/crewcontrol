import { useUser } from '@clerk/clerk-react'
import type { GiftOccasion, JoinView, MyGift, PublicGift, PublicTrip } from '@cc/types'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { GuestFloorPlan, YoureIn } from '@/components/SharedFloorPlan'
import { GiftBox } from '@/components/GiftArt'
import { TileArt } from '@/components/TileArt'
import { TripView } from '@/components/TripView'
import { useToast } from '@/components/Toast'
import { ApiError, api } from '@/lib/api'
import { forgetGift, recallGift } from '@/lib/gift-memory'
import { AnnouncementsSection } from './GuestAnnouncements'
import { ChangeRequestsSection } from './GuestChangeRequests'
import { useMyRequests } from './GuestRequests'
import { InterestTile } from './GuestInterest'
import { QuestionsSection } from './GuestQuestions'
import { hasJoined, MyTripPanel } from './JoinPage'
import { NotFoundPage } from './NotFoundPage'
import { OrganizerRoom } from './OrganizerRoom'
import { MyAddOns } from './MyAddOns'
import { GiftNotesSection, useGiftNotes } from './GiftNotes'
import { GiftVideoButton } from '@/components/GiftVideo'
import { Gift } from 'lucide-react'

export function GuestTripPage() {
  const { slug = '' } = useParams()
  const [trip, setTrip] = useState<PublicTrip | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { isSignedIn, user } = useUser()
  const userId = user?.id
  // Someone on the trip sees their place here, with what the organizers posted (owner's decision, 2026-10-29).
  const [view, setView] = useState<JoinView | null>(null)
  // Opened from a gift link (issue #124), or again in the browser that opened one: their spot is paid for, so the page
  // says so instead of how to pay. Someone who joined without it claims it here.
  const token = useSearchParams()[0].get('gift') ?? recallGift(slug)
  const [gift, setGift] = useState<PublicGift | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [claimError, setClaimError] = useState<string | null>(null)
  const toast = useToast()

  useEffect(() => {
    setGift(null)
    if (!token) return
    api.getPublicGift(token).then(
      (g) => g.status === 'open' && g.trip.slug === slug && setGift(g),
      () => {}
    )
  }, [token, slug])

  useEffect(() => {
    api
      .getPublicTrip(slug)
      .then((t) => {
        setTrip(t)
        document.title = `${t.name} · Travel HQ`
      })
      .catch((err: unknown) =>
        setError(
          err instanceof ApiError && err.status === 404
            ? 'not-found'
            : 'This trip could not be loaded.'
        )
      )
  }, [slug])

  useEffect(() => {
    setView(null)
    if (!isSignedIn) return
    let live = true
    api
      .getJoin(slug, token ?? undefined)
      .then((v) => live && setView(v))
      .catch(() => {})
    return () => {
      live = false
    }
    // Switching accounts in the same tab reads the new person's place (and sections) afresh.
  }, [slug, isSignedIn, userId, token])
  // The organizer's requests (issue #18), for a guest on the trip: open ones lead their place.
  const requests = useMyRequests(slug, !!view && hasJoined(view) && !view.claimable)
  // Notes for the trip's gifted guests (owner's decisions, 2026-12-06): for accepted guests and the trip's organizers.
  const [giftNotes, setGiftNotes] = useGiftNotes(slug, !!isSignedIn && !!view)
  // The gift they claimed here, for their gift video (issue #147); read again when their place changes (a claim).
  const [myGift, setMyGift] = useState<MyGift | null>(null)
  useEffect(() => {
    setMyGift(null)
    if (!view || !hasJoined(view)) return
    let live = true
    api.getMyGift(slug).then(
      (r) => live && setMyGift(r.gift),
      () => {}
    )
    return () => {
      live = false
    }
  }, [slug, view])

  if (error === 'not-found')
    return (
      <NotFoundPage message="This trip doesn't exist, or the organizer hasn't published it yet." />
    )
  if (error) return <NotFoundPage message={error} />
  if (!trip) return <div className="min-h-screen bg-ground" aria-busy="true" />
  const mine = view && hasJoined(view) && !view.claimable
  // An organizer going on their own trip picks their room here (owner's decision, 2026-11-28).
  const me = view?.me
  const organizerGoing = mine && me?.organizerTripId && me.status === 'approved' ? me : null
  // On a plan shared with names, the guest's own place leads Rooms (owner's decision, 2026-11-28).
  const myPlan =
    mine && view.floorPlan?.tiles.some((t) => t.room?.places.some((p) => p.you))
      ? view.floorPlan
      : null
  // On the trip already but joined without the gift (issue #124): claiming it accepts them, with nothing to pay.
  const unclaimed = mine && view.gift && token ? view.gift : null
  async function claim() {
    if (!token || claiming) return
    setClaiming(true)
    setClaimError(null)
    try {
      const v = await api.claimGift(slug, token)
      setView(v)
      forgetGift(slug)
      api.getPublicTrip(slug).then(setTrip, () => {})
      toast({ text: 'Your spot is claimed. You’re on the crew!' })
    } catch (err) {
      setClaimError(err instanceof ApiError ? err.message : 'It didn’t go through. Try again.')
    } finally {
      setClaiming(false)
    }
  }
  return (
    <TripView
      trip={trip}
      // One button under Rooms for everyone; accepted guests see names when the organizer shared them (owner's
      // decision, 2026-11-28).
      floorPlan={
        mine && view.floorPlan ? (
          <GuestFloorPlan plan={view.floorPlan} />
        ) : trip.floorPlan ? (
          <GuestFloorPlan plan={trip.floorPlan} anonymous />
        ) : undefined
      }
      youreIn={myPlan ? <YoureIn plan={myPlan} /> : undefined}
      myRoom={
        view && organizerGoing ? (
          <OrganizerRoom
            view={{ ...view, trip, me: organizerGoing }}
            named={!!myPlan}
            // The rooms' places and the organizer's own part follow the move.
            onSaved={() => {
              api.getPublicTrip(slug).then(setTrip, () => {})
              api.getJoin(slug).then(setView, () => {})
            }}
          />
        ) : undefined
      }
      mine={
        mine
          ? {
              place: (
                <>
                  {requests.open}
                  {unclaimed && (
                    <GiftTile gift={unclaimed} onClaim={claim} busy={claiming} error={claimError}>
                      {unclaimed.giverName} covered your spot. Claim it and you’re on the crew, with
                      nothing more to sign.
                    </GiftTile>
                  )}
                  {/* Until they claim it, no payment steps: the spot is a gift (owner's decision, 2026-11-28). */}
                  {!unclaimed && <MyTripPanel view={view} onChange={setView} />}
                  {!unclaimed && myGift && <MyGiftVideo gift={myGift} trip={trip} />}
                  {/* The person a gift is for reads their notes right after their place (owner's decision, 2026-12-06). */}
                  {giftNotes
                    .filter((g) => g.forYou)
                    .map((g) => (
                      <GiftNotesSection
                        key={g.giftId}
                        slug={slug}
                        gift={g}
                        onChange={setGiftNotes}
                      />
                    ))}
                  {/* Accepted guests ask the organizers for a change here (issue #82). */}
                  <ChangeRequestsSection slug={slug} organizer={trip.organizerName} />
                  {requests.closed}
                </>
              ),
              announcements: <AnnouncementsSection slug={slug} />,
            }
          : undefined
      }
      // Add-ons (issue #14): a guest on the trip adds them here; someone opening a gift sees no prices.
      addOns={
        mine && !unclaimed ? (
          <MyAddOns
            trip={trip}
            view={view}
            onChange={(v) => {
              setView(v)
              api.getPublicTrip(slug).then(setTrip, () => {})
            }}
          />
        ) : token || unclaimed ? null : undefined
      }
      // An accepted guest sees every section, those for accepted guests only included (issue #85).
      sections={view?.sections ?? trip.sections}
      // And the itinerary, one for accepted guests only included (issue #174).
      itinerary={view?.itinerary ?? trip.itinerary}
      gift={
        gift && token && !mine ? (
          <GiftTile gift={gift} join={`/t/${slug}/join?gift=${encodeURIComponent(token)}`}>
            {gift.giverName} covered your spot. Sign the trip agreement and you’re on the crew.
          </GiftTile>
        ) : undefined
      }
      notes={giftNotes
        .filter((g) => !g.forYou)
        .map((g) => (
          <GiftNotesSection key={g.giftId} slug={slug} gift={g} onChange={setGiftNotes} />
        ))}
      questions={<QuestionsSection trip={trip} />}
      interest={<InterestTile trip={trip} />}
    />
  )
}

/** Their gift as a video to keep (issue #147), on their trip page once the gift link is used up. */
function MyGiftVideo({ gift, trip }: { gift: MyGift; trip: PublicTrip }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <h2 className="flex items-center gap-3 text-xl font-extrabold">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
          <Gift className="h-5 w-5" aria-hidden="true" />
        </span>
        Your gift from {gift.giverName}
      </h2>
      <p className="text-body">
        Relive the unwrap: a short video of your gift
        {gift.note || gift.notes.length > 0 ? ', with the notes it came with,' : ''} to keep or
        share.
      </p>
      <GiftVideoButton input={{ ...gift, trip }} className="self-start" />
    </section>
  )
}

/**
 * "Want in?" for the person a gift is for (issue #124): their name and the occasion, and Claim my spot. Nothing about
 * money (owner's decision, 2026-11-28): the spot is a gift. It opens the join page, or claims it for someone already
 * on the trip.
 */
function GiftTile({
  gift,
  join,
  onClaim,
  busy = false,
  error,
  children,
}: {
  gift: { name: string; giverName: string; occasion: GiftOccasion }
  join?: string
  onClaim?: () => void
  busy?: boolean
  error?: string | null
  children: ReactNode
}) {
  const heading =
    gift.occasion === 'birthday'
      ? `Happy birthday, ${gift.name}!`
      : gift.occasion === 'celebration'
        ? `Time to celebrate, ${gift.name}!`
        : `This one’s for you, ${gift.name}!`
  const button =
    'mt-1 flex min-h-[50px] items-center justify-center rounded-xl bg-marigold px-5 text-[17px] font-semibold text-ink hover:brightness-95 disabled:opacity-60'
  return (
    <div className="relative overflow-hidden rounded-2xl bg-royal p-6 text-white shadow-card">
      <TileArt />
      <div className="relative flex flex-col gap-3">
        {error && (
          <p role="alert" className="rounded-lg bg-white px-3 py-2 font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <GiftBox className="h-14 w-16" />
        <h2 className="font-display text-[28px] font-extrabold leading-tight">{heading}</h2>
        <p className="text-[15px] text-white/85">{children}</p>
        {join ? (
          <Link to={join} className={button}>
            Claim my spot
          </Link>
        ) : (
          <button type="button" onClick={onClaim} disabled={busy} className={button}>
            {busy ? 'Claiming…' : 'Claim my spot'}
          </button>
        )}
      </div>
    </div>
  )
}
