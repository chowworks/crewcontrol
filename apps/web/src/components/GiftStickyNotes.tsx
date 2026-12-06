// The crew's notes on the gift reveal (owner's ask, 2026-12-06: "a lil razzle dazzle"; sticky notes picked over a card
// deck and chat bubbles): coloured notes pop onto the purple, tilted like a wall of notes.
import type { PublicGift } from '@cc/types'
import './GiftStickyNotes.css'

type Note = PublicGift['notes'][number]

const NOTE_COLORS = ['bg-marigold', 'bg-avatar-pink', 'bg-avatar-lavender', 'bg-avatar-peach']
const TILTS = [-3, 2.5, -1.5, 3, -2.5, 1.5]

/** The notes the crew left the person a gift is for, on their gift link. Nothing when there are none. */
export function GiftStickyNotes({ notes, name }: { notes: Note[]; name: string }) {
  if (notes.length === 0) return null
  return (
    <section className="relative mx-auto mt-8 max-w-lg">
      <h2 className="text-center font-display text-3xl font-extrabold text-white">
        Your crew left you {notes.length === 1 ? 'a note' : 'notes'}
      </h2>
      <p className="mt-1 text-center text-white/85">
        {notes.length === 1 ? 'Someone' : `${notes.length} people`} wrote to you, {name}.
      </p>
      <ul className="mt-6 grid gap-5 sm:grid-cols-2">
        {notes.map((n, i) => (
          <li
            key={i}
            className={`notes-pop rounded-md p-5 text-ink shadow-[0_10px_24px_rgba(15,28,46,0.35)] ${NOTE_COLORS[i % NOTE_COLORS.length]}`}
            style={{
              ['--tilt' as string]: `${TILTS[i % TILTS.length]}deg`,
              animationDelay: `${0.5 + i * 0.25}s`,
            }}
          >
            <p className="font-display text-xl font-semibold leading-snug">“{n.body}”</p>
            <p className="mt-3 text-sm font-semibold">— {n.authorName}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
