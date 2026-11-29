import {
  REQUEST_ANSWER_MAX,
  type RequestAnswers,
  type RequestQuestion,
  type RequestQuestionKind,
  type TripRequest,
} from '@cc/types'
import { CalendarClock, ListChecks, MapPin, Text, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'

// What the organizer's requests to guests (issue #18) share between Trip Control and the guest's trip page: how each
// kind of question is answered, how an answer reads, and the form a guest (or an organizer for them) fills in.

export const filled =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg bg-royal px-4 text-sm font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
export const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-royal bg-white px-3 text-sm font-semibold text-royal hover:bg-royal-pale disabled:opacity-60'
export const field =
  'min-h-[48px] w-full rounded-lg border border-[#5B6B80] bg-white px-3 py-2.5 text-base text-ink focus:outline-none focus:ring-2 focus:ring-royal'
const bad = 'border-2 border-[#B42318]'

export const KIND: Record<RequestQuestionKind, { label: string; icon: LucideIcon }> = {
  text: { label: 'Short answer', icon: Text },
  place: { label: 'Place', icon: MapPin },
  datetime: { label: 'Date and time', icon: CalendarClock },
  choice: { label: 'Pick one', icon: ListChecks },
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "Jan 15", or "Jan 15, 2028" when `year`: a calendar day, YYYY-MM-DD, with no time zone. */
export function dayText(iso: string, year = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}${year ? `, ${m[1]}` : ''}`
}

/** "Thu Feb 11, 1:15 PM": a date-and-time answer, on the trip's own clock as the guest typed it. */
export function whenText(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v)
  if (!m) return v
  const weekday = WEEKDAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]
  const h = Number(m[4])
  return `${weekday} ${MONTHS[+m[2] - 1]} ${+m[3]}, ${h % 12 || 12}:${m[5]} ${h < 12 ? 'AM' : 'PM'}`
}

/** An answer as it reads: a date and time in words, "—" when left blank. */
export const answerText = (q: RequestQuestion, answers: RequestAnswers | null | undefined) => {
  const v = answers?.[q.id] ?? ''
  if (!v) return '—'
  return q.kind === 'datetime' ? whenText(v) : v
}

/**
 * An answer as shown to organizers: a place is a link that opens it in Maps (a search, so an address or a name both
 * work), for planning pickups. Nothing is sent anywhere until they tap it.
 */
export function AnswerValue({
  q,
  answers,
}: {
  q: RequestQuestion
  answers: RequestAnswers | null | undefined
}) {
  const v = answers?.[q.id] ?? ''
  if (q.kind !== 'place' || !v) return <>{answerText(q, answers)}</>
  return (
    <a
      className="font-semibold text-royal underline [overflow-wrap:anywhere]"
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v)}`}
      target="_blank"
      rel="noreferrer"
    >
      {v}
    </a>
  )
}

/** Every problem with the answers, by question id, before the button is pressed. */
export function answerProblems(questions: RequestQuestion[], answers: RequestAnswers) {
  const problems: Record<string, string> = {}
  for (const q of questions) {
    const v = (answers[q.id] ?? '').trim()
    if (q.kind === 'datetime' && v && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))
      problems[q.id] = 'Pick a date and a time.'
    // A choice the organizer has since reworded or removed no longer counts.
    else if (q.kind === 'choice' && v && !q.choices.includes(v)) problems[q.id] = 'Pick one.'
    else if (!v && !q.optional)
      problems[q.id] =
        q.kind === 'choice'
          ? 'Pick one.'
          : q.kind === 'datetime'
            ? 'Pick a date and a time.'
            : 'Answer this one.'
    else if ((q.kind === 'text' || q.kind === 'place') && v.length > REQUEST_ANSWER_MAX)
      problems[q.id] = `Keep it to ${REQUEST_ANSWER_MAX.toLocaleString('en-US')} characters.`
  }
  return problems
}

/**
 * The questions as a form. A date and time is two native pickers (date, time) kept as one "YYYY-MM-DDTHH:mm" value;
 * a choice is a list of large tappable rows. `problems` show beside their question once `shown`.
 */
export function AnswerFields({
  questions,
  answers,
  onChange,
  problems,
  shown,
}: {
  questions: RequestQuestion[]
  answers: RequestAnswers
  onChange: (a: RequestAnswers) => void
  problems: Record<string, string>
  shown: boolean
}) {
  const set = (id: string, v: string) => onChange({ ...answers, [id]: v })
  return (
    <>
      {questions.map((q, i) => {
        // A problem with what's typed shows at once; a question left blank, once they try to send.
        const problem = shown || answers[q.id] ? problems[q.id] : undefined
        const id = `answer-${q.id}`
        const label = (
          <>
            {q.label}
            {q.optional && <span className="font-normal text-muted"> (you can skip it)</span>}
          </>
        )
        if (q.kind === 'choice')
          return (
            <fieldset
              key={q.id}
              className="flex flex-col gap-2"
              aria-describedby={problem ? `${id}-p` : undefined}
            >
              <legend className="mb-1.5 font-semibold">{label}</legend>
              {q.choices.map((c) => {
                const on = answers[q.id] === c
                return (
                  <label
                    key={c}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl px-3 ${on ? 'border-2 border-royal bg-royal-pale' : problem ? bad : 'border border-rule'}`}
                  >
                    <input
                      type="radio"
                      name={id}
                      className="h-5 w-5 accent-royal"
                      checked={on}
                      // A choice that can be skipped can be taken back by tapping it again.
                      onChange={() => set(q.id, c)}
                      onClick={() => on && q.optional && set(q.id, '')}
                    />
                    <span className="[overflow-wrap:anywhere]">{c}</span>
                  </label>
                )
              })}
              {problem && <Problem id={`${id}-p`} text={problem} />}
            </fieldset>
          )
        if (q.kind === 'datetime')
          return (
            <DateTimeField
              key={q.id}
              id={id}
              label={label}
              n={i + 1}
              value={answers[q.id] ?? ''}
              problem={problem}
              onChange={(v) => set(q.id, v)}
            />
          )
        return (
          <div key={q.id} className="flex flex-col gap-1.5">
            <label htmlFor={id} className="font-semibold">
              {label}
            </label>
            {q.kind === 'place' && (
              <span className="-mt-1 text-sm text-muted">An address or the name of a place</span>
            )}
            <textarea
              id={id}
              rows={q.kind === 'place' ? 1 : 2}
              className={`${field} resize-y ${problem ? bad : ''}`}
              value={answers[q.id] ?? ''}
              onChange={(e) => set(q.id, e.target.value)}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${id}-p` : undefined}
            />
            {problem && <Problem id={`${id}-p`} text={problem} />}
          </div>
        )
      })}
    </>
  )
}

function DateTimeField({
  id,
  label,
  n,
  value,
  problem,
  onChange,
}: {
  id: string
  label: ReactNode
  n: number
  value: string
  problem?: string
  onChange: (v: string) => void
}) {
  // Each half is kept as typed until both are there, so picking the time first isn't lost.
  const [date, setDate] = useState(value.slice(0, 10))
  const [time, setTime] = useState(value.slice(11, 16))
  const update = (d: string, t: string) => {
    setDate(d)
    setTime(t)
    onChange(d && t ? `${d}T${t}` : d || t ? `${d}|${t}` : '')
  }
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby={`${id}-l`}>
      <span id={`${id}-l`} className="font-semibold">
        {label}
      </span>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="date"
          aria-label={`Question ${n}: date`}
          className={`${field} ${problem ? bad : ''}`}
          value={date}
          onChange={(e) => update(e.target.value, time)}
        />
        <input
          type="time"
          aria-label={`Question ${n}: time`}
          className={`${field} ${problem ? bad : ''}`}
          value={time}
          onChange={(e) => update(date, e.target.value)}
        />
      </div>
      {problem && <Problem id={`${id}-p`} text={problem} />}
    </div>
  )
}

export function Problem({ id, text }: { id?: string; text: string }) {
  return (
    <p id={id} className="text-sm font-semibold text-[#B42318]">
      {text}
    </p>
  )
}

/** The answers ready to send: trimmed, blanks left out. */
export const cleanAnswers = (
  questions: RequestQuestion[],
  answers: RequestAnswers
): RequestAnswers =>
  Object.fromEntries(
    questions.flatMap((q) => {
      const v = (answers[q.id] ?? '').trim()
      return v ? [[q.id, v]] : []
    })
  )

/**
 * A guest's answers to the trip's requests, for their Details on Trip Control (issue #18). Read when shown, so the
 * answers are never part of the trip itself. Nothing when no request asks them.
 */
export function GuestAnswers({ tripId, guestId }: { tripId: string; guestId: string }) {
  const [list, setList] = useState<TripRequest[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    api
      .getRequests(tripId)
      .then((d) => live && setList(d))
      .catch(() => live && setError(true))
    return () => {
      live = false
    }
  }, [tripId])
  const mine = (list ?? []).flatMap((r) => {
    const g = r.guests.find((x) => x.guestId === guestId)
    return g && !r.answersDeletedAt && r.status !== 'scheduled' ? [{ r, g }] : []
  })
  if (error)
    return (
      <section className="py-4">
        <p role="alert" className="text-sm font-semibold text-[#B42318]">
          Their answers to your requests could not be loaded.
        </p>
      </section>
    )
  if (mine.length === 0) return null
  return (
    <section className="py-4">
      <h3 className="mb-1.5 text-sm font-semibold text-muted">Answers to your requests</h3>
      <div className="flex flex-col gap-3">
        {mine.map(({ r, g }) => (
          <div key={r.id} className="text-sm">
            <div className="font-semibold">{r.title}</div>
            {g.answer ? (
              <dl className="flex flex-col gap-0.5">
                {r.questions.map((q) => (
                  <div key={q.id}>
                    <dt className="inline text-muted">{q.label} </dt>
                    <dd className="inline [overflow-wrap:anywhere]">
                      <AnswerValue q={q} answers={g.answer?.answers} />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted">Not answered yet · due {dayText(r.dueDate)}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
