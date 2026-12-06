// REVIEW ONLY: three looks for the crew's notes on the gift reveal, picked with ?notes=a|b|c (owner's ask, 2026-12-06:
// "a lil razzle dazzle"). When the owner picks one, keep it, delete the others, this switch and ReviewSwitch.
import type { PublicGift } from '@cc/types'
import { ChevronLeft, ChevronRight, Heart } from 'lucide-react'
import { useState } from 'react'
import { avatarColor } from './Announcements'
import './GiftNotesReveal.variants.css'

type Note = PublicGift['notes'][number]

const initials = (name: string) =>
  name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .replace('.', '')

const NOTE_COLORS = ['bg-marigold', 'bg-avatar-pink', 'bg-avatar-lavender', 'bg-avatar-peach']
const TILTS = [-3, 2.5, -1.5, 3, -2.5, 1.5]

/** A: sticky notes. Coloured cards pop onto the purple, tilted like a wall of notes. */
function StickyNotes({ notes, name }: { notes: Note[]; name: string }) {
  return (
    <section className="relative mx-auto mt-8 max-w-lg">
      <h2 className="text-center font-display text-3xl font-extrabold text-white">
        Your crew left you notes
      </h2>
      <p className="mt-1 text-center text-white/85">
        {notes.length} people wrote to you, {name}.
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

/** B: a deck. One big note at a time on its own card, flipped with arrows, like opening birthday cards. */
function NoteDeck({ notes }: { notes: Note[] }) {
  const [i, setI] = useState(0)
  const n = notes[i]
  return (
    <section className="relative mx-auto mt-8 max-w-lg">
      <h2 className="text-center font-display text-3xl font-extrabold text-white">
        You’ve got {notes.length} {notes.length === 1 ? 'card' : 'cards'}
      </h2>
      <div className="relative mt-6">
        {/* The cards still to open, peeking out behind. */}
        {notes.length - i > 2 && (
          <div className="absolute inset-x-6 -bottom-4 h-full rotate-2 rounded-2xl bg-avatar-lavender" />
        )}
        {notes.length - i > 1 && (
          <div className="absolute inset-x-3 -bottom-2 h-full -rotate-1 rounded-2xl bg-avatar-pink" />
        )}
        <article
          key={i}
          className="notes-deal relative flex min-h-[260px] flex-col justify-between rounded-2xl bg-white p-7 shadow-card"
        >
          <Heart className="h-8 w-8 fill-marigold text-marigold" aria-hidden="true" />
          <p className="my-5 font-display text-2xl font-semibold leading-snug text-ink">{n.body}</p>
          <p className="flex items-center gap-3 font-semibold">
            <span
              className={`grid h-10 w-10 place-items-center rounded-full text-sm font-bold text-ink ${avatarColor(n.authorName)}`}
              aria-hidden="true"
            >
              {initials(n.authorName)}
            </span>
            {n.authorName}
          </p>
        </article>
      </div>
      <div className="mt-6 flex items-center justify-center gap-4 text-white">
        <button
          type="button"
          disabled={i === 0}
          onClick={() => setI(i - 1)}
          aria-label="Previous note"
          className="grid h-11 w-11 place-items-center rounded-full border border-white disabled:opacity-40"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <span className="font-semibold">
          {i + 1} of {notes.length}
        </span>
        <button
          type="button"
          disabled={i === notes.length - 1}
          onClick={() => setI(i + 1)}
          aria-label="Next note"
          className="grid h-11 min-w-11 items-center justify-center rounded-full bg-marigold px-4 font-semibold text-ink disabled:opacity-40"
        >
          {i === notes.length - 1 ? (
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          ) : (
            'Open the next one'
          )}
        </button>
      </div>
    </section>
  )
}

/** C: the group chat. Notes fly in as bubbles from both sides, each with its writer's colour. */
function ChatBubbles({ notes }: { notes: Note[] }) {
  return (
    <section className="relative mx-auto mt-8 max-w-lg">
      <h2 className="text-center font-display text-3xl font-extrabold text-white">
        Your crew has something to say
      </h2>
      <ul className="mt-6 flex flex-col gap-4">
        {notes.map((n, i) => {
          const right = i % 2 === 1
          return (
            <li
              key={i}
              className={`flex items-end gap-2.5 ${right ? 'notes-right flex-row-reverse' : 'notes-left'}`}
              style={{ animationDelay: `${0.5 + i * 0.6}s` }}
            >
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold text-ink ${avatarColor(n.authorName)}`}
                aria-hidden="true"
              >
                {initials(n.authorName)}
              </span>
              <div
                className={`max-w-[80%] rounded-3xl px-4 py-3 ${right ? 'rounded-br-md bg-marigold text-ink' : 'rounded-bl-md bg-white text-ink'}`}
              >
                <p className="text-xs font-semibold text-muted">{n.authorName}</p>
                <p className="text-[17px]">{n.body}</p>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The look ?notes= asks for, or null for the plain list inside the card. */
export function notesLook(): 'a' | 'b' | 'c' | null {
  const v = new URLSearchParams(window.location.search).get('notes')
  return v === 'a' || v === 'b' || v === 'c' ? v : null
}

export function GiftNotesRevealVariant({ notes, name }: { notes: Note[]; name: string }) {
  const look = notesLook()
  if (notes.length === 0 || !look) return null
  if (look === 'a') return <StickyNotes notes={notes} name={name} />
  if (look === 'b') return <NoteDeck notes={notes} />
  return <ChatBubbles notes={notes} />
}
