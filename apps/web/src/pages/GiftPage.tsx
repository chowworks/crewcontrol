// Where a gift link lands (issue #124, owner's decisions 2026-11-28): no sign-in. A surprise opens on a wrapped gift that
// says who it's from, never the trip; "Unwrap it" pops the lid off onto the trip's name, the giver's note and "nothing to
// pay". A gift that isn't a surprise opens straight onto that card. A birthday adds balloons and "Happy birthday".
import type { PublicGift } from '@cc/types'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Balloons, Confetti, GiftBox } from '@/components/GiftArt'
import { Heart } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { api, ApiError } from '@/lib/api'
import { dateRange } from '@/lib/format'
import { forgetGift, rememberGift } from '@/lib/gift-memory'
import { NoteList } from './GiftNotes'
import { GiftNotesRevealVariant, notesLook } from '@/components/GiftNotesReveal.variants'
import { ReviewSwitch } from '@/ReviewSwitch'

const filled =
  'inline-flex min-h-[48px] items-center justify-center rounded-lg bg-royal px-5 font-semibold text-white hover:bg-royal-dark'
const outlined =
  'inline-flex min-h-[48px] items-center justify-center rounded-lg border border-royal bg-white px-5 font-semibold text-royal hover:bg-royal-pale'

/** The line over the trip's name on the reveal. */
function leadLine(g: PublicGift) {
  if (g.occasion === 'birthday') return `Happy birthday, ${g.name}! You’re going to`
  if (g.occasion === 'celebration') return `Time to celebrate, ${g.name}! You’re going to`
  return `Surprise, ${g.name}! You’re going to`
}

export function GiftPage() {
  const { token = '' } = useParams()
  const [gift, setGift] = useState<PublicGift | null>(null)
  const [missing, setMissing] = useState(false)
  const [stage, setStage] = useState<'wrapped' | 'opening' | 'open'>('wrapped')

  useEffect(() => {
    api.getPublicGift(token).then(
      (g) => {
        setGift(g)
        if (g.status === 'open') rememberGift(g.trip.slug, token)
        else forgetGift(g.trip.slug)
        if (!g.surprise) setStage('open')
      },
      (err) => setMissing(err instanceof ApiError ? err.status === 404 : true)
    )
  }, [token])

  function unwrap() {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setStage(still ? 'open' : 'opening')
    if (!still) setTimeout(() => setStage('open'), 600)
  }

  if (missing || (gift && gift.status !== 'open'))
    return (
      <div className="min-h-screen bg-ground text-ink">
        <header className="mx-auto flex max-w-[640px] items-center px-5 py-4">
          <Logo />
        </header>
        <main className="mx-auto max-w-[640px] px-5 pb-12">
          <section className="mt-4 flex flex-col items-start gap-3 rounded-2xl bg-white p-6 shadow-card">
            <GiftBox className="h-16 w-20" />
            <h1 className="text-2xl font-extrabold">
              {gift?.status === 'claimed'
                ? 'This gift was claimed'
                : 'This gift link doesn’t work any more'}
            </h1>
            <p className="text-body">
              {gift?.status === 'claimed'
                ? 'Someone already signed up with it. If that was you, your spot is on your trip page.'
                : 'It was cancelled, or the trip has stopped taking sign-ups. Ask whoever sent it.'}
            </p>
            {gift && (
              <Link to={`/t/${gift.trip.slug}`} className={outlined}>
                See the trip page
              </Link>
            )}
          </section>
        </main>
      </div>
    )

  if (!gift) return <div className="min-h-screen bg-royal" aria-busy="true" />

  const birthday = gift.occasion === 'birthday'
  if (stage !== 'open')
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-royal px-4 py-10 text-center text-white">
        {birthday && <Balloons />}
        <p className="relative font-display text-lg font-semibold text-marigold">
          {birthday ? `Happy birthday, ${gift.name}!` : `${gift.name},`}
        </p>
        <h1 className="relative mt-1 max-w-md text-4xl font-extrabold leading-tight">
          {gift.giverName} {birthday ? 'got you something.' : 'sent you something.'}
        </h1>
        <GiftBox className="relative my-10 h-48 w-56" open={stage === 'opening'} />
        <button
          type="button"
          onClick={unwrap}
          disabled={stage === 'opening'}
          className="relative inline-flex min-h-[52px] items-center rounded-lg bg-marigold px-8 text-lg font-semibold text-ink"
        >
          Unwrap it
        </button>
      </div>
    )

  const { trip } = gift
  const join = `/t/${trip.slug}/join?gift=${encodeURIComponent(token)}`
  return (
    <div className="relative min-h-screen overflow-hidden bg-royal px-4 pb-10 pt-8">
      {gift.surprise && <Confetti />}
      {birthday && <Balloons />}
      <main className="gift-reveal relative mx-auto max-w-lg overflow-hidden rounded-2xl bg-white shadow-card">
        {trip.coverUrl && (
          <img src={trip.coverUrl} alt="" className="h-52 w-full object-cover sm:h-64" />
        )}
        <div className="p-5 sm:p-6">
          <p className="font-display text-lg font-semibold text-royal">{leadLine(gift)}</p>
          <h1 className="text-3xl font-extrabold leading-tight">{trip.name}</h1>
          <p className="mt-1 text-body">
            {dateRange(trip.startDate, trip.endDate)}
            {trip.destination && ` · ${trip.destination}`}
          </p>
          {gift.note && (
            <div className="mt-4 rounded-xl bg-royal-pale px-4 py-3">
              <p className="text-sm font-semibold text-royal">A note from {gift.giverName}</p>
              <p className="mt-1 whitespace-pre-line text-ink">{gift.note}</p>
            </div>
          )}
          <p className="mt-4 font-semibold">Your spot is paid for. You have nothing to pay.</p>
          <ul className="mt-2 list-disc pl-6 text-body">
            <li>
              Sign in
              {gift.emailLocked && ` with the email ${gift.giverName} has for you`} and fill in your
              details.
            </li>
            <li>Sign the trip agreement.</li>
            <li>That’s it. You’re on the crew.</li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to={join} className={filled}>
              Claim my spot
            </Link>
            <Link to={`/t/${trip.slug}?gift=${encodeURIComponent(token)}`} className={outlined}>
              See the trip page
            </Link>
          </div>
          {/* What the crew wrote them (owner's decision, 2026-12-06): here, before they even sign in. */}
          {gift.notes.length > 0 && !notesLook() && (
            <section className="mt-6 flex flex-col gap-3 border-t border-rule pt-5">
              <h2 className="flex items-center gap-3 text-xl font-extrabold">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
                  <Heart className="h-5 w-5" aria-hidden="true" />
                </span>
                Notes from your crew
              </h2>
              <NoteList notes={gift.notes} />
            </section>
          )}
        </div>
      </main>
      {/* REVIEW ONLY: the notes' three looks (?notes=a|b|c). */}
      <GiftNotesRevealVariant notes={gift.notes} name={gift.name} />
      {notesLook() && (
        <ReviewSwitch
          param="notes"
          options={[
            { value: 'a', label: 'A Sticky notes' },
            { value: 'b', label: 'B Cards' },
            { value: 'c', label: 'C Chat' },
          ]}
        />
      )}
    </div>
  )
}
