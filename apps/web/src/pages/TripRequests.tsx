import {
  REQUEST_CHOICE_MAX,
  REQUEST_CHOICES_MAX,
  REQUEST_NOTE_MAX,
  REQUEST_QUESTION_MAX,
  REQUEST_QUESTIONS_MAX,
  REQUEST_TITLE_MAX,
  tripToday,
  type OrganizerTrip,
  type RequestAnswers,
  type RequestAudience,
  type RequestGuest,
  type RequestInput,
  type RequestQuestion,
  type RequestQuestionKind,
  type TripRequest,
} from '@cc/types'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardList,
  Download,
  Eye,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useUser } from '@clerk/clerk-react'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { Dropdown } from '@/components/Dropdown'
import { PaidTag } from '@/components/PaidTag'
import { useToast } from '@/components/Toast'
import { api, ApiError } from '@/lib/api'
import { saveFile } from '@/lib/csv'
import {
  AnswerFields,
  KIND,
  Problem,
  answerProblems,
  AnswerValue,
  cleanAnswers,
  dayText,
  field,
  filled,
  outlined,
} from './RequestParts'
import { AskDialog } from './PaidFeaturesPage'
import { IconCircle } from './TripGuests'

// Trip Control's requests to guests (issue #18; owner's decisions, 2026-10-29 and 2026-11-28): the organizer asks
// every guest the same questions (pickup times, what they eat), sees who hasn't answered and downloads the answers.
// A card under Announcements lists them; once a request's answer-by date has passed with guests still waiting, it is
// one of the Actions. Answers are kept encrypted and deleted 30 days after the trip.

const tagBase = 'rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide'
const firstName = (name: string) => name.split(' ')[0] || name

/** "Courtney", "Courtney and Jasmine", "Courtney, Jasmine and Renee", "Courtney, Jasmine and 3 more". */
function names(list: string[]): string {
  const first = list.map(firstName)
  if (first.length <= 1) return first.join('')
  if (first.length <= 3) return `${first.slice(0, -1).join(', ')} and ${first[first.length - 1]}`
  return `${first.slice(0, 2).join(', ')} and ${first.length - 2} more`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The toast once a request is sent or scheduled. */
const sentText = (trip: OrganizerTrip, input: RequestInput) =>
  input.sendOn
    ? `Scheduled ${input.title} for ${dayText(input.sendOn)}. We’ll email your guests around 9 AM that day.`
    : `Sent ${input.title} to ${plural(audienceCount(trip, input.audience), 'guest', 'guests')}. We emailed them.`

/** Who each audience asks now, as the API works it out (requests.service.ts `asks`). */
export function audienceCount(trip: OrganizerTrip, audience: RequestAudience): number {
  return trip.guests.filter(
    (g) =>
      g.status === 'approved' ||
      (audience === 'joined' && g.status === 'interested' && g.waitlistedAt === null)
  ).length
}

const waitingOf = (r: TripRequest) => r.guests.filter((g) => g.answer === null)

/** An open request whose answer-by date has passed with guests still waiting: one of the Actions. */
const overdue = (r: TripRequest, today: string) =>
  r.status === 'open' && r.dueDate < today && waitingOf(r).length > 0

type Mode =
  | { kind: 'new' }
  | { kind: 'edit'; id: string }
  | { kind: 'answers'; id: string }
  | { kind: 'answerFor'; id: string; guestId: string }
  | { kind: 'remind'; id: string }
  | { kind: 'delete'; id: string }

/** Trip Control's requests: the Actions rows for overdue ones, and the card listing them (with its dialogs). */
export function useTripRequests(trip: OrganizerTrip | null): {
  actionRows: ReactNode[]
  card: ReactNode
} {
  const toast = useToast()
  const [data, setData] = useState<TripRequest[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode | null>(null)
  // A paid feature (owner's decision, 2026-11-30): without it the card is locked, its requests and answers too.
  const [locked, setLocked] = useState<boolean | null>(null)
  const [ad, setAd] = useState(false)
  useEffect(() => {
    if (!trip) return
    api.getTripFeatures(trip.id).then(
      (f) => setLocked(!f.includes('guest_requests')),
      () => setLocked(true)
    )
  }, [trip])
  useEffect(() => {
    if (!trip || locked !== false) return
    api
      .getRequests(trip.id)
      .then(setData)
      .catch((err) =>
        setError(
          err instanceof ApiError
            ? err.message
            : 'The Trip Guest Questionnaire could not be loaded.'
        )
      )
  }, [trip, locked])

  if (!trip || locked === null) return { actionRows: [], card: null }
  if (locked)
    return {
      actionRows: [],
      card: (
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex flex-wrap items-center gap-3 text-xl font-extrabold">
              <IconCircle icon={ClipboardList} />
              Trip Guest Questionnaire
              <PaidTag locked />
            </h2>
            <button type="button" className={filled} onClick={() => setAd(true)}>
              <Lock className="mr-1.5 h-4 w-4" aria-hidden="true" />
              New questionnaire
            </button>
          </div>
          <p className="text-body">
            Ask every guest the same questions, like pickup times or what they eat, and see who
            hasn’t answered.
          </p>
          {ad && <RequestsAd onClose={() => setAd(false)} />}
        </section>
      ),
    }
  const tripId = trip.id
  const list = data ?? []
  const today = tripToday(trip.timeZone)
  const current = mode && 'id' in mode ? list.find((r) => r.id === mode.id) : undefined

  /**
   * Saves, toasts and refreshes the red count. Resolves to why it didn't save, or null once it did. `done` can read the
   * list as saved, so the toast says what the API did (a request may have gone out since the page loaded).
   */
  async function change(
    step: () => Promise<TripRequest[]>,
    done: string | ((saved: TripRequest[]) => string),
    undo?: () => void
  ) {
    try {
      const saved = await step()
      setData(saved)
      setError(null)
      toast({
        text: typeof done === 'string' ? done : done(saved),
        ...(undo ? { action: { label: 'Undo', onClick: undo } } : {}),
      })
      window.dispatchEvent(new Event('cc:actions-changed'))
      return null
    } catch (err) {
      return err instanceof ApiError ? err.message : 'That didn’t save. Try again.'
    }
  }

  /** What went wrong, on the card's alert line, with the list read again: the page may be out of date. */
  function failed(problem: string) {
    setError(problem)
    api
      .getRequests(tripId)
      .then(setData)
      .catch(() => {})
  }

  async function setOpen(r: TripRequest, open: boolean) {
    const problem = await change(
      () => (open ? api.reopenRequest(tripId, r.id) : api.closeRequest(tripId, r.id)),
      open ? `${r.title} is open again.` : `${r.title} is closed.`,
      () => void setOpen(r, !open)
    )
    if (problem) failed(problem)
  }

  async function download(r: TripRequest): Promise<string | null> {
    try {
      const file = await api.exportRequest(tripId, r.id)
      saveFile(file.filename, new Blob(['﻿' + file.csv], { type: 'text/csv;charset=utf-8' }))
      toast({ text: `Downloaded the answers to ${r.title}.` })
      return null
    } catch (err) {
      return err instanceof ApiError ? err.message : 'The download didn’t start. Try again.'
    }
  }

  const actionRows = list
    .filter((r) => overdue(r, today))
    .map((r) => {
      const waiting = waitingOf(r)
      return (
        <li
          key={`request-${r.id}`}
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule py-3 first:border-t-0"
        >
          <div className="flex min-w-0 flex-[1_1_240px] items-start gap-3">
            <IconCircle icon={ClipboardList} />
            <div className="min-w-0">
              <div className="font-semibold">
                {r.title}
                <span className="font-normal text-muted"> · Request</span>
              </div>
              <div className="text-sm text-body">
                {waiting.length === 1 ? '1 guest hasn’t' : `${waiting.length} guests haven’t`}{' '}
                answered, and it was due {dayText(r.dueDate)}:{' '}
                {names(waiting.map((g) => g.guestName))}.
              </div>
            </div>
          </div>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              className={filled}
              onClick={() => setMode({ kind: 'remind', id: r.id })}
            >
              Remind them
            </button>
            <button
              type="button"
              className={outlined}
              onClick={() => setMode({ kind: 'answers', id: r.id })}
            >
              Answers
            </button>
          </div>
        </li>
      )
    })

  const dialogs = (
    <>
      {mode?.kind === 'new' && (
        <EditorDialog
          trip={trip}
          onClose={() => setMode(null)}
          onSave={async (input) => {
            const problem = await change(
              () => api.createRequest(tripId, input),
              sentText(trip, input)
            )
            if (!problem) setMode(null)
            return problem
          }}
        />
      )}
      {mode?.kind === 'edit' && current && (
        <EditorDialog
          trip={trip}
          r={current}
          onClose={() => setMode(null)}
          onSave={async (input) => {
            const problem = await change(
              () => api.updateRequest(tripId, current.id, input),
              (saved) => {
                const now = saved.find((x) => x.id === current.id)
                if (current.status !== 'scheduled' || !now) return `Saved ${input.title}.`
                return now.status === 'scheduled'
                  ? sentText(trip, input)
                  : sentText(trip, { ...input, sendOn: '' })
              }
            )
            if (!problem) setMode(null)
            return problem
          }}
        />
      )}
      {mode?.kind === 'answers' && current && (
        <AnswersDialog
          r={current}
          onClose={() => setMode(null)}
          onRemind={() => setMode({ kind: 'remind', id: current.id })}
          onAnswerFor={(guestId) => setMode({ kind: 'answerFor', id: current.id, guestId })}
          onDownload={() => download(current)}
          onSetOpen={(open) => {
            setMode(null)
            void setOpen(current, open)
          }}
        />
      )}
      {mode?.kind === 'answerFor' && current && (
        <AnswerForDialog
          r={current}
          g={current.guests.find((g) => g.guestId === mode.guestId)!}
          onClose={() => setMode({ kind: 'answers', id: current.id })}
          onSave={async (answers) => {
            const g = current.guests.find((x) => x.guestId === mode.guestId)!
            const problem = await change(
              () => api.answerRequestFor(tripId, current.id, mode.guestId, answers),
              `Saved ${firstName(g.guestName)}’s answers.`
            )
            if (!problem) setMode({ kind: 'answers', id: current.id })
            return problem
          }}
        />
      )}
      {mode?.kind === 'remind' && current && (
        <RemindDialog
          r={current}
          onCancel={() => setMode(null)}
          onRemind={async () => {
            try {
              const res = await api.remindRequest(tripId, current.id)
              setData(res.requests)
              setMode(null)
              toast({ text: `Reminded ${plural(res.reminded, 'guest', 'guests')} by email.` })
            } catch (err) {
              setMode(null)
              failed(err instanceof ApiError ? err.message : 'The reminder didn’t send. Try again.')
            }
          }}
        />
      )}
      {mode?.kind === 'delete' && current && (
        <ConfirmDialog
          title={`Delete ${current.title}?`}
          confirmLabel="Delete it"
          onConfirm={async () => {
            setMode(null)
            const problem = await change(
              () => api.deleteRequest(tripId, current.id),
              `Deleted ${current.title}. It won’t go out.`
            )
            if (problem) failed(problem)
          }}
          onCancel={() => setMode(null)}
        >
          <p>
            It hasn’t gone out yet, so no guest has seen it. It won’t go out on{' '}
            {dayText(current.sendOn ?? '')}.
          </p>
        </ConfirmDialog>
      )}
    </>
  )

  const card = (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex flex-wrap items-center gap-3 text-xl font-extrabold">
          <IconCircle icon={ClipboardList} />
          Trip Guest Questionnaire
          <PaidTag />
        </h2>
        <button type="button" className={filled} onClick={() => setMode({ kind: 'new' })}>
          New questionnaire
        </button>
      </div>
      <p className="text-body">
        Ask every guest the same questions, like pickup times or what they eat, and see who hasn’t
        answered.
      </p>
      {error && (
        <p role="alert" className="font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      {list.length > 0 && (
        <ul>
          {list.map((r) => {
            const answered = r.guests.length - waitingOf(r).length
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule py-3"
              >
                <div className="min-w-0 flex-[1_1_240px]">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="[overflow-wrap:anywhere]">{r.title}</span>
                    <span
                      className={`${tagBase} ${r.status === 'open' ? 'bg-[#FDF1D8] text-[#6B4A0B]' : r.status === 'scheduled' ? 'bg-royal-pale text-royal' : 'bg-[#F2F4F7] text-[#344054]'}`}
                    >
                      {r.status === 'open'
                        ? 'Open'
                        : r.status === 'scheduled'
                          ? 'Scheduled'
                          : 'Closed'}
                    </span>
                  </div>
                  <div className="text-sm text-body">
                    {r.status === 'scheduled'
                      ? `Goes out ${dayText(r.sendOn ?? '')} around 9 AM to ${plural(r.guests.length, r.audience === 'accepted' ? 'accepted guest' : 'guest', r.audience === 'accepted' ? 'accepted guests' : 'guests')} so far · Due ${dayText(r.dueDate)}`
                      : r.answersDeletedAt
                        ? `Answers deleted ${dayText(r.answersDeletedAt, true)}, 30 days after the trip`
                        : `${answered} of ${r.guests.length} ${r.audience === 'accepted' ? 'accepted guests' : 'guests'} answered · ${
                            r.status === 'open'
                              ? `Due ${dayText(r.dueDate)}`
                              : `Closed ${dayText(r.closedAt ?? '')}`
                          }`}
                  </div>
                </div>
                {r.status === 'scheduled' ? (
                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      className={filled}
                      onClick={() => setMode({ kind: 'edit', id: r.id })}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className={outlined}
                      onClick={() => setMode({ kind: 'delete', id: r.id })}
                    >
                      Delete
                    </button>
                  </div>
                ) : (
                  !r.answersDeletedAt && (
                    <div className="ml-auto flex gap-2">
                      <button
                        type="button"
                        className={filled}
                        onClick={() => setMode({ kind: 'answers', id: r.id })}
                      >
                        Answers
                      </button>
                      {r.status === 'open' && (
                        <button
                          type="button"
                          className={outlined}
                          onClick={() => setMode({ kind: 'edit', id: r.id })}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
      {dialogs}
    </section>
  )
  return { actionRows, card }
}

// ── New and edit ─────────────────────────────────────────────────────────────

/** YYYY-MM-DD plus `n` days. */
function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  return new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10)
}

const newId = () => Math.random().toString(36).slice(2, 10)
const blank = (): RequestQuestion => ({
  id: newId(),
  label: '',
  kind: 'text',
  choices: [],
  optional: false,
})

/** Every problem with the request, by field ("title", "due", or a question's id), before the button is pressed. */
function editorProblems(
  input: RequestInput,
  o: {
    today: string
    isNew: boolean
    later: boolean
    /** The day a scheduled request was saved with: kept as it is, it can stay today (it goes out this morning). */
    savedSendOn: string | null
    /** The last day it can go out: the day before its answers are deleted. */
    lastSendOn: string
    /** How many it asks, when pressing the button sends it now; null otherwise. */
    asked: number | null
  }
): Record<string, string> {
  const { today, isNew, later } = o
  const p: Record<string, string> = {}
  if (!input.title.trim()) p.title = 'Give it a title.'
  else if (input.title.trim().length > REQUEST_TITLE_MAX)
    p.title = `Keep it to ${REQUEST_TITLE_MAX} characters.`
  if (input.note.trim().length > REQUEST_NOTE_MAX)
    p.note = `Keep it to ${REQUEST_NOTE_MAX.toLocaleString('en-US')} characters.`
  if (o.asked === 0)
    p.who =
      input.audience === 'accepted'
        ? 'Nobody is accepted on the trip yet.'
        : 'Nobody has signed up yet.'
  if (later && !input.sendOn) p.send = 'Pick the day it goes out.'
  else if (later && input.sendOn < today) p.send = 'Pick a day after today, or send it now.'
  else if (later && input.sendOn === today && input.sendOn !== o.savedSendOn)
    p.send = 'Pick a day after today, or send it now.'
  else if (later && input.sendOn > o.lastSendOn)
    p.send = `Pick a day before ${dayText(addDays(o.lastSendOn, 1), true)}, when its answers are deleted.`
  if (!input.dueDate) p.due = 'Pick the date to answer by.'
  else if (isNew && input.dueDate < today) p.due = 'Pick today or a later date.'
  else if (input.sendOn && input.dueDate < input.sendOn)
    p.due = 'Pick a day on or after the day it goes out.'
  for (const q of input.questions) {
    if (!q.label.trim()) p[q.id] = 'Write the question.'
    else if (q.label.trim().length > REQUEST_QUESTION_MAX)
      p[q.id] = `Keep it to ${REQUEST_QUESTION_MAX} characters.`
    else if (q.kind === 'choice') {
      const c = q.choices.map((x) => x.trim()).filter(Boolean)
      if (c.length < 2) p[q.id] = 'Give it at least two choices.'
      else if (new Set(c.map((x) => x.toLowerCase())).size !== c.length)
        p[q.id] = 'Two choices are the same.'
      else if (c.some((x) => x.length > REQUEST_CHOICE_MAX))
        p[q.id] = `Keep each choice to ${REQUEST_CHOICE_MAX} characters.`
    }
  }
  return p
}

function EditorDialog({
  trip,
  r,
  onClose,
  onSave,
}: {
  trip: OrganizerTrip
  r?: TripRequest
  onClose: () => void
  onSave: (input: RequestInput) => Promise<string | null>
}) {
  const isNew = !r
  // A new request, or one still waiting to go out, picks when it goes out.
  const canSchedule = isNew || r.status === 'scheduled'
  const [later, setLater] = useState(r?.status === 'scheduled')
  const [sendOn, setSendOn] = useState(r?.sendOn ?? '')
  const [title, setTitle] = useState(r?.title ?? '')
  const [note, setNote] = useState(r?.note ?? '')
  const [audience, setAudience] = useState<RequestAudience>(r?.audience ?? 'accepted')
  const [dueDate, setDueDate] = useState(r?.dueDate ?? '')
  const [questions, setQuestions] = useState<RequestQuestion[]>(r?.questions ?? [blank()])
  const [shown, setShown] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const me = useUser().user?.firstName
  // Once anyone has answered, every question already on it keeps how it's answered (the API refuses a change).
  const anyAnswered = (r?.guests ?? []).some((g) => g.answer)
  const locked = (q: RequestQuestion) =>
    anyAnswered && (r?.questions ?? []).some((x) => x.id === q.id)

  const input: RequestInput = {
    title: title.trim(),
    note: note.trim(),
    audience,
    dueDate,
    sendOn: later ? sendOn : '',
    questions: questions.map((q) => ({
      ...q,
      label: q.label.trim(),
      choices: q.kind === 'choice' ? q.choices.map((c) => c.trim()).filter(Boolean) : [],
    })),
  }
  // Pressing the button sends it to guests now: a new request, or a scheduled one switched to now.
  const sendsNow = canSchedule && !later
  const asked = audienceCount(trip, audience)
  const lastSendOn = addDays(deleteOnOf(trip.endDate), -1)
  const problems = editorProblems(input, {
    today: tripToday(trip.timeZone),
    isNew,
    later,
    savedSendOn: r?.sendOn ?? null,
    lastSendOn,
    asked: sendsNow ? asked : null,
  })
  const count = Object.keys(problems).length
  // A problem with what's typed shows at once; a blank field, once they try to send.
  const show = (key: string, typed: boolean) => (shown || typed ? problems[key] : undefined)

  const setQ = (id: string, patch: Partial<RequestQuestion>) =>
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)))
  const move = (i: number, by: number) =>
    setQuestions((qs) => {
      const next = [...qs]
      ;[next[i], next[i + by]] = [next[i + by], next[i]]
      return next
    })

  async function save() {
    setShown(true)
    if (count || saving) return
    if (sendsNow && !confirming) {
      setConfirming(true)
      return
    }
    setConfirming(false)
    setSaving(true)
    setError(null)
    const problem = await onSave(input)
    if (problem) {
      setError(problem)
      setSaving(false)
    }
  }

  return (
    <Dialog title={isNew ? 'New questionnaire' : 'Edit questionnaire'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {(error || (shown && count > 0)) && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error ??
              (count === 1
                ? 'One thing needs fixing before you send it.'
                : `${count} things need fixing before you send it.`)}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="request-title" className="font-semibold">
            Title
          </label>
          <input
            id="request-title"
            className={field}
            value={title}
            placeholder="Pickup details"
            onChange={(e) => setTitle(e.target.value)}
          />
          {show('title', !!title) && <Problem text={problems.title} />}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="request-note" className="font-semibold">
            Add a note for your guests (optional)
          </label>
          <textarea
            id="request-note"
            rows={2}
            className={`${field} resize-y`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {problems.note && <Problem text={problems.note} />}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="font-semibold">Who answers</span>
            <Dropdown
              label="Who answers"
              value={audience}
              onChange={setAudience}
              options={[
                {
                  value: 'accepted',
                  label: `Accepted guests (${audienceCount(trip, 'accepted')})`,
                },
                {
                  value: 'joined',
                  label: `Everyone who signed up (${audienceCount(trip, 'joined')})`,
                },
              ]}
            />
            {problems.who && <Problem text={problems.who} />}
          </div>
          {canSchedule && (
            <div className="flex flex-col gap-1.5">
              <span className="font-semibold">When it goes out</span>
              <Dropdown
                label="When it goes out"
                value={later ? 'later' : 'now'}
                onChange={(v: string) => setLater(v === 'later')}
                options={[
                  { value: 'now', label: 'Now' },
                  { value: 'later', label: 'On a day I pick' },
                ]}
              />
            </div>
          )}
          {canSchedule && later && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="request-send" className="font-semibold">
                Send on
              </label>
              <input
                id="request-send"
                type="date"
                className={field}
                value={sendOn}
                min={addDays(tripToday(trip.timeZone), 1)}
                max={lastSendOn}
                onChange={(e) => setSendOn(e.target.value)}
                aria-describedby="request-send-hint"
              />
              <span id="request-send-hint" className="text-sm text-muted">
                Around 9 AM, trip time. We email your guests then.
              </span>
              {show('send', !!sendOn) && <Problem text={problems.send} />}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="request-due" className="font-semibold">
              Answer by
            </label>
            <input
              id="request-due"
              type="date"
              className={field}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            {show('due', !!dueDate) && <Problem text={problems.due} />}
          </div>
        </div>
        <h3 className="mt-1 text-lg font-extrabold">Questions</h3>
        <ol className="flex flex-col gap-3">
          {questions.map((q, i) => {
            const problem = show(q.id, !!q.label)
            const isLocked = locked(q)
            return (
              <li key={q.id} className="flex flex-col gap-2 rounded-xl border border-rule p-3">
                <div className="flex items-start gap-2">
                  <span className="mt-3 w-4 text-sm font-bold text-muted">{i + 1}</span>
                  <input
                    aria-label={`Question ${i + 1}`}
                    className={`${field} flex-1`}
                    value={q.label}
                    placeholder={i === 0 ? 'Where should we pick you up?' : ''}
                    onChange={(e) => setQ(q.id, { label: e.target.value })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-6">
                  {isLocked ? (
                    <span className="text-sm text-muted">
                      {KIND[q.kind].label} · locked, since guests have answered
                    </span>
                  ) : (
                    <Dropdown
                      label={`How question ${i + 1} is answered`}
                      className="w-[210px]"
                      value={q.kind}
                      onChange={(kind: RequestQuestionKind) =>
                        setQ(q.id, {
                          kind,
                          choices:
                            kind === 'choice' && q.choices.length === 0 ? ['', ''] : q.choices,
                        })
                      }
                      options={(Object.keys(KIND) as RequestQuestionKind[]).map((k) => {
                        const Icon = KIND[k].icon
                        return {
                          value: k,
                          label: KIND[k].label,
                          icon: <Icon className="h-4 w-4 text-royal" aria-hidden="true" />,
                        }
                      })}
                    />
                  )}
                  <label className="flex min-h-[44px] items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-royal"
                      checked={q.optional}
                      onChange={(e) => setQ(q.id, { optional: e.target.checked })}
                    />
                    Guests can skip it
                  </label>
                  <div className="ml-auto flex">
                    <IconButton
                      label={`Move question ${i + 1} up`}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                      label={`Move question ${i + 1} down`}
                      disabled={i === questions.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                      label={`Remove question ${i + 1}`}
                      disabled={questions.length === 1}
                      onClick={() => setQuestions((qs) => qs.filter((x) => x.id !== q.id))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                </div>
                {q.kind === 'choice' && (
                  <div className="flex flex-col gap-2 pl-6">
                    {q.choices.map((c, ci) => (
                      <div key={ci} className="flex items-center gap-1">
                        <input
                          aria-label={`Question ${i + 1}, choice ${ci + 1}`}
                          className={`${field} flex-1`}
                          value={c}
                          onChange={(e) =>
                            setQ(q.id, {
                              choices: q.choices.map((x, xi) => (xi === ci ? e.target.value : x)),
                            })
                          }
                        />
                        <IconButton
                          label={`Remove choice ${ci + 1}`}
                          disabled={q.choices.length <= 2}
                          onClick={() =>
                            setQ(q.id, { choices: q.choices.filter((_, xi) => xi !== ci) })
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      </div>
                    ))}
                    {q.choices.length < REQUEST_CHOICES_MAX && (
                      <button
                        type="button"
                        className="inline-flex min-h-[44px] items-center gap-1 self-start text-sm font-semibold text-royal"
                        onClick={() => setQ(q.id, { choices: [...q.choices, ''] })}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Add a choice
                      </button>
                    )}
                  </div>
                )}
                {problem && (
                  <div className="pl-6">
                    <Problem text={problem} />
                  </div>
                )}
              </li>
            )
          })}
        </ol>
        {questions.length < REQUEST_QUESTIONS_MAX && (
          <button
            type="button"
            className={`${outlined} gap-2 self-start px-4`}
            onClick={() => setQuestions((qs) => [...qs, blank()])}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add a question
          </button>
        )}
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-body">
          Only you, the trip’s other organizers and each guest see their answers. We keep them
          encrypted and delete them on {dayText(deleteOnOf(trip.endDate), true)}, 30 days after the
          trip ends.
        </p>
        <div className="flex flex-wrap justify-end gap-2.5">
          <button type="button" className={outlined} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`${outlined} gap-1.5`}
            onClick={() => setPreviewing(true)}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Preview
          </button>
          <button type="submit" className={filled} disabled={saving}>
            {saving
              ? 'Saving…'
              : canSchedule && later
                ? sendOn
                  ? `Schedule for ${dayText(sendOn)}`
                  : 'Schedule it'
                : sendsNow
                  ? `Send to ${plural(asked, 'guest', 'guests')}`
                  : 'Save changes'}
          </button>
        </div>
      </form>
      {previewing && (
        <PreviewDialog
          input={input}
          from={r?.createdByName || me || 'Your organizer'}
          deleteOn={deleteOnOf(trip.endDate)}
          onClose={() => setPreviewing(false)}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={`Send ${input.title} to ${plural(asked, 'guest', 'guests')}?`}
          confirmLabel="Send it"
          onConfirm={() => void save()}
          onCancel={() => setConfirming(false)}
        >
          <p>
            We’ll email each of them and show it at the top of their trip page.{' '}
            {audience === 'accepted' ? 'Guests you accept later' : 'Guests who sign up later'} are
            asked too.
          </p>
        </ConfirmDialog>
      )}
    </Dialog>
  )
}

/**
 * The questionnaire as a guest will see it, before it goes out (owner's ask, 2026-12-01): the card from their trip
 * page with the questions open below it, to try. Nothing typed here is saved or sent.
 */
function PreviewDialog({
  input,
  from,
  deleteOn,
  onClose,
}: {
  input: RequestInput
  from: string
  deleteOn: string
  onClose: () => void
}) {
  const [answers, setAnswers] = useState<RequestAnswers>({})
  const questions = input.questions.filter((q) => q.label)
  return (
    <Dialog title="Preview" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-body">
          This is what your guests see. Try answering: nothing you type here is saved or sent.
        </p>
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-xl font-extrabold leading-tight">
              {from} has {questions.length === 1 ? 'a question' : 'a few questions'}
            </h3>
            <p className="text-sm text-muted">
              {input.title || 'Untitled'}
              {input.dueDate && ` · Answer by ${dayText(input.dueDate)}`}
            </p>
          </div>
        </div>
        {input.note && (
          <p className="whitespace-pre-wrap text-[15px] text-body [overflow-wrap:anywhere]">
            {input.note}
          </p>
        )}
        {questions.length ? (
          <AnswerFields
            questions={questions}
            answers={answers}
            onChange={setAnswers}
            problems={answerProblems(questions, answers)}
            shown={false}
          />
        ) : (
          <p className="text-body">Add a question to see it here.</p>
        )}
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-body">
          Only {from} and the trip’s organizers see your answers. You can change them until {from}{' '}
          closes the questionnaire. We delete them on {dayText(deleteOn, true)}, 30 days after the
          trip.
        </p>
        <div className="flex justify-end">
          <button type="button" className={`${filled} gap-1.5`} onClick={onClose}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Back to editing
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/** The day answers are deleted: 30 days after the trip's last day (as the API works it out). */
function deleteOnOf(endDate: string): string {
  const d = new Date(`${endDate}T00:00:00Z`)
  return new Date(d.getTime() + 30 * 86_400_000).toISOString().slice(0, 10)
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-11 w-11 place-items-center rounded-lg text-royal hover:bg-royal-pale disabled:text-[#A0AEC0] disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

// ── Answers ──────────────────────────────────────────────────────────────────

function AnswersDialog({
  r,
  onClose,
  onRemind,
  onAnswerFor,
  onDownload,
  onSetOpen,
}: {
  r: TripRequest
  onClose: () => void
  onRemind: () => void
  onAnswerFor: (guestId: string) => void
  onDownload: () => Promise<string | null>
  onSetOpen: (open: boolean) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const waiting = waitingOf(r)
  const answered = r.guests.filter((g) => g.answer !== null)
  const isOpen = r.status === 'open'
  // A table on a computer when it fits; on a phone (or with many questions) each guest's answers as a list.
  const table = r.questions.length <= 4
  const cols = { gridTemplateColumns: `180px repeat(${r.questions.length}, minmax(0, 1fr))` }
  return (
    <Dialog title={r.title} onClose={onClose} wide>
      <div className="flex flex-col gap-4">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <p className="text-body">
          {answered.length} of {r.guests.length}{' '}
          {r.audience === 'accepted' ? 'accepted guests' : 'guests'} answered ·{' '}
          {isOpen ? `Due ${dayText(r.dueDate)}` : 'Closed'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`${outlined} gap-2`}
            disabled={answered.length === 0}
            onClick={() => void onDownload().then(setError)}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download answers
          </button>
          <button type="button" className={outlined} onClick={() => onSetOpen(!isOpen)}>
            {isOpen ? 'Close questionnaire' : 'Reopen questionnaire'}
          </button>
        </div>
        {r.questions
          .filter((q) => q.kind === 'choice')
          .map((q) => (
            <div key={q.id} className="rounded-xl border border-rule p-3">
              <div className="mb-1 font-semibold">{q.label}</div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-body">
                {q.choices.map((c) => (
                  <span key={c}>
                    <b>{answered.filter((g) => g.answer?.answers[q.id] === c).length}</b> {c}
                  </span>
                ))}
              </div>
            </div>
          ))}
        {waiting.length > 0 && (
          <>
            <h3 className="text-lg font-extrabold">Waiting on {waiting.length}</h3>
            <ul className="flex flex-col">
              {waiting.map((g) => (
                <li
                  key={g.guestId}
                  className="flex flex-wrap items-center gap-3 border-t border-rule py-2.5 first:border-t-0"
                >
                  <span className="flex-1 font-semibold">{g.guestName}</span>
                  {isOpen && (
                    <button
                      type="button"
                      className={outlined}
                      onClick={() => onAnswerFor(g.guestId)}
                    >
                      Answer for {firstName(g.guestName)}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {isOpen && (
              <button type="button" className={`${filled} self-start`} onClick={onRemind}>
                Remind{' '}
                {waiting.length === 1
                  ? firstName(waiting[0].guestName)
                  : `the ${waiting.length} who haven’t answered`}
              </button>
            )}
            {isOpen && r.remindedAt && (
              <p className="text-sm text-muted">Last reminded {dayText(r.remindedAt)}.</p>
            )}
          </>
        )}
        {answered.length > 0 && (
          <>
            <h3 className="text-lg font-extrabold">Answered</h3>
            {table && (
              <div className="hidden gap-4 text-sm font-semibold text-muted sm:grid" style={cols}>
                <span>Guest</span>
                {r.questions.map((q) => (
                  <span key={q.id} className="[overflow-wrap:anywhere]">
                    {q.label}
                  </span>
                ))}
              </div>
            )}
            <ul className="flex flex-col">
              {answered.map((g) => (
                <AnsweredRow
                  key={g.guestId}
                  r={r}
                  g={g}
                  table={table}
                  cols={cols}
                  onChange={isOpen ? () => onAnswerFor(g.guestId) : undefined}
                />
              ))}
            </ul>
          </>
        )}
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-body">
          We delete these answers on {dayText(r.deleteOn, true)}, 30 days after the trip. A file you
          download is yours to delete. Each download is noted in the trip log.
        </p>
      </div>
    </Dialog>
  )
}

function AnsweredRow({
  r,
  g,
  table,
  cols,
  onChange,
}: {
  r: TripRequest
  g: RequestGuest
  table: boolean
  cols: CSSProperties
  onChange?: () => void
}) {
  const who = (
    <span className="font-semibold">
      {g.guestName}
      {g.answer?.answeredByName && (
        <span className="block text-xs font-normal text-muted">
          Answered by {g.answer.answeredByName}
        </span>
      )}
      {onChange && (
        <span className="block">
          <button
            type="button"
            className={`${outlined} mt-1`}
            onClick={onChange}
            aria-label={`Change ${g.guestName}’s answers`}
          >
            Change
          </button>
        </span>
      )}
    </span>
  )
  return (
    <li className="border-t border-rule py-3 first:border-t-0">
      {table && (
        <div className="hidden gap-4 sm:grid" style={cols}>
          {who}
          {r.questions.map((q) => (
            <span key={q.id} className="text-sm [overflow-wrap:anywhere]">
              <AnswerValue q={q} answers={g.answer?.answers} />
            </span>
          ))}
        </div>
      )}
      <dl className={`flex flex-col gap-1 ${table ? 'sm:hidden' : ''}`}>
        {who}
        {r.questions.map((q) => (
          <div key={q.id} className="text-sm">
            <dt className="inline text-muted">{q.label} </dt>
            <dd className="inline [overflow-wrap:anywhere]">
              <AnswerValue q={q} answers={g.answer?.answers} />
            </dd>
          </div>
        ))}
      </dl>
    </li>
  )
}

function AnswerForDialog({
  r,
  g,
  onClose,
  onSave,
}: {
  r: TripRequest
  g: RequestGuest
  onClose: () => void
  onSave: (answers: RequestAnswers) => Promise<string | null>
}) {
  const [answers, setAnswers] = useState<RequestAnswers>(g.answer?.answers ?? {})
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const problems = answerProblems(r.questions, answers)
  const count = Object.keys(problems).length
  const first = firstName(g.guestName)

  async function save() {
    setShown(true)
    if (count || saving) return
    setSaving(true)
    const problem = await onSave(cleanAnswers(r.questions, answers))
    if (problem) {
      setError(problem)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Answer for ${g.guestName}`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {(error || (shown && count > 0)) && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error ??
              (count === 1
                ? 'One question still needs an answer.'
                : `${count} questions still need an answer.`)}
          </p>
        )}
        <p className="text-body">
          Fill in what {first} told you. {first} sees these answers on their trip page, and the trip
          log notes that you answered for them.
        </p>
        <AnswerFields
          questions={r.questions}
          answers={answers}
          onChange={setAnswers}
          problems={problems}
          shown={shown}
        />
        <div className="flex flex-wrap justify-end gap-2.5">
          <button type="button" className={outlined} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={filled} disabled={saving}>
            {saving ? 'Saving…' : 'Save answers'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function RemindDialog({
  r,
  onCancel,
  onRemind,
}: {
  r: TripRequest
  onCancel: () => void
  onRemind: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const waiting = waitingOf(r)
  return (
    <ConfirmDialog
      title={`Remind ${plural(waiting.length, 'guest', 'guests')}?`}
      confirmLabel={busy ? 'Sending…' : 'Send reminder'}
      disabled={busy}
      onCancel={onCancel}
      onConfirm={() => {
        setBusy(true)
        void onRemind()
      }}
    >
      <p>
        We’ll email {names(waiting.map((g) => g.guestName))} a reminder to answer {r.title}
        {r.remindedAt ? `. You last reminded them ${dayText(r.remindedAt)}` : ''}.
      </p>
    </ConfirmDialog>
  )
}

/** What an organizer sees on pressing New questionnaire when the trip doesn't have it, as the room planner's. */
function RequestsAd({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  if (asking) return <AskDialog feature="guest_requests" onClose={onClose} onSent={() => {}} />
  return (
    <Dialog title="Trip Guest Questionnaire" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-lg font-bold text-ink">
          Get everyone’s details without chasing the chat.
        </p>
        <ul className="flex flex-col gap-2 text-body">
          {[
            'Ask every guest the same questions: pickup times, flights, what they eat.',
            'Guests answer on their trip page; you see who hasn’t yet and remind them.',
            'Download the answers as a spreadsheet.',
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-1 h-4 w-4 shrink-0 text-royal" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm">
          The Trip Guest Questionnaire is a paid feature, being tried by a few organizers first.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAsking(true)} className={filled}>
            Ask for early access
          </button>
          <Link to="/organize/features" className={outlined}>
            See paid features
          </Link>
        </div>
      </div>
    </Dialog>
  )
}
