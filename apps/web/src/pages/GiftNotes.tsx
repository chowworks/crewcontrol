// Notes for a trip's gifted guests (owner's decisions, 2026-12-06): guests accepted on the trip, and its owners and
// organizers (2026-12-10), leave notes for the person a gift is for, one section per gift; the person it's for reads
// theirs near the top of their place once they claim it, and on their gift link before that (GiftPage). Authors remove their own notes, owners any. No emails.
import type { GiftNote, GiftNotes } from '@cc/types'
import { Heart } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useToast } from '@/components/Toast'
import { api, ApiError } from '@/lib/api'

const filled =
  'inline-flex min-h-[44px] items-center justify-center rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-xl border border-royal px-4 font-semibold text-royal hover:bg-royal-pale'

/** The trip's gifts that take notes, for a signed-in guest or organizer; none for anyone else. */
export function useGiftNotes(slug: string, on: boolean) {
  const [gifts, setGifts] = useState<GiftNotes[]>([])
  useEffect(() => {
    setGifts([])
    if (!on) return
    let live = true
    api.getGiftNotes(slug).then(
      (g) => live && setGifts(g),
      () => {}
    )
    return () => {
      live = false
    }
  }, [slug, on])
  return [gifts, setGifts] as const
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .replace('.', '')

/** "Dec 4", or "Today". */
function when(at: string) {
  const d = new Date(at)
  if (d.toDateString() === new Date().toDateString()) return 'Today'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** The notes themselves, oldest first: also on the gift link, where nobody removes one. */
export function NoteList({
  notes,
  canRemove,
  onRemove,
}: {
  notes: (Pick<GiftNote, 'authorName' | 'body' | 'createdAt'> & Partial<GiftNote>)[]
  canRemove?: (n: GiftNote) => boolean
  onRemove?: (n: GiftNote) => void
}) {
  return (
    <ul className="flex flex-col">
      {notes.map((n, i) => (
        <li
          key={n.id ?? i}
          className="flex gap-3 border-t border-rule py-3 first:border-t-0 first:pt-0"
        >
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-royal-pale text-[13px] font-semibold text-royal"
            aria-hidden="true"
          >
            {initials(n.authorName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <span className="font-semibold">{n.authorName}</span>{' '}
              <span className="text-muted">· {when(n.createdAt)}</span>
            </p>
            <p className="whitespace-pre-line break-words text-ink">{n.body}</p>
          </div>
          {n.id && canRemove?.(n as GiftNote) && (
            <button
              type="button"
              onClick={() => onRemove?.(n as GiftNote)}
              className={`${outlined} shrink-0 self-start text-sm`}
            >
              Remove
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** One gift's notes on the trip page: read, written by the crew, and read by the person it's for. */
export function GiftNotesSection({
  slug,
  gift,
  onChange,
}: {
  slug: string
  gift: GiftNotes
  onChange: (gifts: GiftNotes[]) => void
}) {
  const toast = useToast()
  const [body, setBody] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<GiftNote | null>(null)
  const { name } = gift
  const problem = body.trim() ? null : 'Write a note first.'
  // The person it's for sees nothing until there's a note to read.
  if (gift.forYou && gift.notes.length === 0) return null

  async function post(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (problem || busy) return
    setBusy(true)
    try {
      onChange(await api.addGiftNote(slug, gift.giftId, body.trim()))
      setBody('')
      setTried(false)
      setError(null)
      toast({ text: `Note posted for ${name}.` })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Your note didn’t post. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(n: GiftNote) {
    setRemoving(null)
    try {
      onChange(await api.removeGiftNote(slug, n.id))
      setError(null)
      toast({ text: 'Note removed.' })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The note wasn’t removed. Try again.')
    }
  }

  const occasion =
    gift.occasion === 'birthday'
      ? ' for their birthday'
      : gift.occasion === 'celebration'
        ? ' to celebrate'
        : ''
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      {error && (
        <p role="alert" className="font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      <h2 className="flex items-center gap-3 text-xl font-extrabold">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
          <Heart className="h-5 w-5" aria-hidden="true" />
        </span>
        {gift.forYou ? 'Notes from your crew' : `Notes for ${name}`}
      </h2>
      <p className="text-body">
        {gift.forYou
          ? 'What the crew wrote you. Only people on the trip see these.'
          : `${gift.giverName} gave ${name} a spot on this trip${occasion}. ${
              gift.canWrite ? `Leave ${name} a note. ` : ''
            }Everyone on the trip sees the notes, ${name} too.`}
      </p>
      {gift.notes.length > 0 ? (
        <NoteList
          notes={gift.notes}
          canRemove={(n) => n.mine || gift.removeAny}
          onRemove={setRemoving}
        />
      ) : (
        <p className="text-muted">No notes yet.</p>
      )}
      {gift.canWrite && (
        <form onSubmit={post} noValidate className="flex flex-col gap-2 border-t border-rule pt-4">
          <label htmlFor={`note-${gift.giftId}`} className="text-sm font-semibold">
            Leave a note for {name}
          </label>
          <textarea
            id={`note-${gift.giftId}`}
            rows={3}
            maxLength={1000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="rounded-xl border border-rule bg-white px-3 py-2.5 text-[16px]"
          />
          {tried && problem && (
            <span className="text-sm font-semibold text-[#B42318]">{problem}</span>
          )}
          <button type="submit" disabled={busy} className={`${filled} self-start`}>
            Post note
          </button>
        </form>
      )}
      {removing && (
        <ConfirmDialog
          title="Remove this note?"
          confirmLabel="Remove note"
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        >
          <p>
            {removing.mine
              ? `It comes off the trip page for everyone, ${name} included.`
              : `${removing.authorName}’s note comes off the trip page for everyone, ${name} included.`}
          </p>
        </ConfirmDialog>
      )}
    </section>
  )
}
