import { useUser } from '@clerk/clerk-react'
import type { JoinView, PublicGift, PublicTrip } from '@cc/types'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { GuestFloorPlan, YoureIn } from '@/components/SharedFloorPlan'
import { GiftBox } from '@/components/GiftArt'
import { TileArt } from '@/components/TileArt'
import { TripView } from '@/components/TripView'
import { ApiError, api } from '@/lib/api'
import { AnnouncementsSection } from './GuestAnnouncements'
import { ChangeRequestsSection } from './GuestChangeRequests'
import { InterestTile } from './GuestInterest'
import { QuestionsSection } from './GuestQuestions'
import { GiftedSpot, hasJoined, MyTripPanel } from './JoinPage'
import { NotFoundPage } from './NotFoundPage'
import { OrganizerRoom } from './OrganizerRoom'

export function GuestTripPage() {
  const { slug = '' } = useParams()
  const [trip, setTrip] = useState<PublicTrip | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { isSignedIn, user } = useUser()
  const userId = user?.id
  // Someone on the trip sees their place here, with what the organizers posted (owner's decision, 2026-10-29).
  const [view, setView] = useState<JoinView | null>(null)
  // Opened from a gift link (issue #124): their spot is paid for, so the page says so instead of how to pay.
  const token = useSearchParams()[0].get('gift')
  const [gift, setGift] = useState<PublicGift | null>(null)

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
      .getJoin(slug)
      .then((v) => live && setView(v))
      .catch(() => {})
    return () => {
      live = false
    }
    // Switching accounts in the same tab reads the new person's place (and sections) afresh.
  }, [slug, isSignedIn, userId])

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
                  <MyTripPanel view={view} onChange={setView} />
                  {/* Accepted guests ask the organizers for a change here (issue #82). */}
                  <ChangeRequestsSection slug={slug} organizer={trip.organizerName} />
                </>
              ),
              announcements: <AnnouncementsSection slug={slug} />,
            }
          : undefined
      }
      // An accepted guest sees every section, those for accepted guests only included (issue #85).
      sections={view?.sections ?? trip.sections}
      gift={
        gift && token && !mine ? (
          <>
            <GiftedSpot gift={gift} trip={trip} className="rounded-2xl bg-white p-6 shadow-card" />
            <GiftTile gift={gift} join={`/t/${slug}/join?gift=${encodeURIComponent(token)}`} />
          </>
        ) : undefined
      }
      questions={<QuestionsSection trip={trip} />}
      interest={<InterestTile trip={trip} />}
    />
  )
}

/** "Want in?" for the person a gift is for (issue #124): their name and the occasion, and Claim my spot. */
function GiftTile({ gift, join }: { gift: PublicGift; join: string }) {
  const heading =
    gift.occasion === 'birthday'
      ? `Happy birthday, ${gift.name}!`
      : gift.occasion === 'celebration'
        ? `Time to celebrate, ${gift.name}!`
        : `This one’s for you, ${gift.name}!`
  return (
    <div className="relative overflow-hidden rounded-2xl bg-royal p-6 text-white shadow-card">
      <TileArt />
      <div className="relative flex flex-col gap-3">
        <GiftBox className="h-14 w-16" />
        <h2 className="font-display text-[28px] font-extrabold leading-tight">{heading}</h2>
        <p className="text-[15px] text-white/85">
          {gift.giverName} covered your spot. Sign the trip agreement and you’re on the crew.
        </p>
        <Link
          to={join}
          className="mt-1 flex min-h-[50px] items-center justify-center rounded-xl bg-marigold px-5 text-[17px] font-semibold text-ink hover:brightness-95"
        >
          Claim my spot
        </Link>
      </div>
    </div>
  )
}
