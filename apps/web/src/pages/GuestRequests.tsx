import type { MyRequest, RequestAnswers } from '@cc/types'
import { ClipboardList } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Dialog } from '@/components/Dialog'
import { useToast } from '@/components/Toast'
import { api, ApiError } from '@/lib/api'
import {
  AnswerFields,
  answerProblems,
  answerText,
  cleanAnswers,
  dayText,
  filled,
  outlined,
} from './RequestParts'

// The organizer's requests on a guest's trip page (issue #18): open ones at the top of their place, one row for them
// and each traveler they look after; closed ones further down, to look back at what they answered. Only the guest, who
// looks after them and the organizers see the answers.

type Open = { request: MyRequest; guestId: string; readOnly: boolean }

/** The trip page's requests: `open` goes at the top of the guest's place, `closed` under it. Loaded once signed in. */
export function useMyRequests(
  slug: string,
  enabled: boolean
): { open: ReactNode; closed: ReactNode } {
  const toast = useToast()
  const [data, setData] = useState<MyRequest[] | null>(null)
  const [answering, setAnswering] = useState<Open | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setData(null)
    setFailed(false)
    if (!enabled) return
    let live = true
    api
      .getMyRequests(slug)
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [slug, enabled])

  if (failed)
    return {
      open: (
        <p role="alert" className="font-semibold text-[#B42318]">
          The organizer’s questions for you could not be loaded. Refresh the page to try again.
        </p>
      ),
      closed: null,
    }
  if (!data || data.length === 0) return { open: null, closed: null }
  const dialog = answering && (
    <AnswerDialog
      {...answering}
      onClose={() => setAnswering(null)}
      onSave={async (answers) => {
        const d = await api.answerRequest(slug, answering.request.id, answering.guestId, answers)
        setData(d)
        setAnswering(null)
        const t = answering.request.travelers.find((x) => x.guestId === answering.guestId)
        toast({
          text: t && !t.you ? `Sent ${t.name.split(' ')[0]}’s answers.` : 'Answers sent.',
        })
      }}
    />
  )
  const card = (r: MyRequest) => (
    <RequestCard
      key={r.id}
      r={r}
      onOpen={(guestId, readOnly) => setAnswering({ request: r, guestId, readOnly })}
    />
  )
  const open = data.filter((r) => r.status === 'open')
  const closed = data.filter((r) => r.status !== 'open')
  return {
    open: (
      <>
        {open.map(card)}
        {dialog}
      </>
    ),
    closed: closed.length ? <>{closed.map(card)}</> : null,
  }
}

function RequestCard({
  r,
  onOpen,
}: {
  r: MyRequest
  onOpen: (guestId: string, readOnly: boolean) => void
}) {
  const isOpen = r.status === 'open'
  const waiting = r.travelers.some((t) => !t.answers)
  return (
    <section
      className={`flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-card sm:p-6 ${isOpen && waiting ? 'ring-2 ring-marigold' : ''}`}
    >
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold leading-tight">
            {isOpen
              ? `${r.fromName} has ${r.questions.length === 1 ? 'a question' : 'a few questions'}`
              : r.title}
          </h2>
          <p className="text-sm text-muted">
            {isOpen
              ? `${r.title} · Answer by ${dayText(r.dueDate)}`
              : 'Closed: answers can’t change now'}
          </p>
        </div>
      </div>
      {isOpen && r.note && (
        <p className="whitespace-pre-wrap text-[15px] text-body [overflow-wrap:anywhere]">
          {r.note}
        </p>
      )}
      <ul>
        {r.travelers.map((t) => (
          <li
            key={t.guestId}
            className="flex flex-wrap items-center gap-3 border-t border-rule py-3"
          >
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                {t.you ? 'You' : t.name}
                {!t.you && <span className="font-normal text-muted"> · signed up by you</span>}
              </div>
              <div className="text-sm text-muted">
                {t.updatedAt ? `Answered ${dayText(t.updatedAt)}` : 'Not answered yet'}
              </div>
            </div>
            {isOpen ? (
              <button
                type="button"
                className={t.answers ? outlined : filled}
                onClick={() => onOpen(t.guestId, false)}
                aria-label={
                  t.answers
                    ? `Change ${t.you ? 'your' : `${t.name}’s`} answers`
                    : `Answer${t.you ? '' : ` for ${t.name}`}`
                }
              >
                {t.answers ? 'Change answers' : 'Answer'}
              </button>
            ) : (
              t.answers && (
                <button type="button" className={outlined} onClick={() => onOpen(t.guestId, true)}>
                  See answers
                </button>
              )
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function AnswerDialog({
  request: r,
  guestId,
  readOnly,
  onClose,
  onSave,
}: Open & { onClose: () => void; onSave: (answers: RequestAnswers) => Promise<void> }) {
  const t = r.travelers.find((x) => x.guestId === guestId)!
  const [answers, setAnswers] = useState<RequestAnswers>(t.answers ?? {})
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const problems = answerProblems(r.questions, answers)
  const count = Object.keys(problems).length

  async function send() {
    setShown(true)
    if (count || saving) return
    setSaving(true)
    setError(null)
    try {
      await onSave(cleanAnswers(r.questions, answers))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That didn’t send. Try again.')
      setSaving(false)
    }
  }

  const title = t.you ? r.title : `${r.title}: ${t.name}`
  if (readOnly)
    return (
      <Dialog title={title} onClose={onClose}>
        <dl className="flex flex-col gap-3">
          {r.questions.map((q) => (
            <div key={q.id}>
              <dt className="font-semibold">{q.label}</dt>
              <dd className="text-body [overflow-wrap:anywhere]">{answerText(q, t.answers)}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
    )
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void send()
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
        <AnswerFields
          questions={r.questions}
          answers={answers}
          onChange={setAnswers}
          problems={problems}
          shown={shown}
        />
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm text-body">
          Only {r.fromName} and the trip’s organizers see{' '}
          {t.you ? 'your' : `${t.name.split(' ')[0]}’s`} answers. You can change them until{' '}
          {r.fromName} closes the questionnaire. We delete them on {dayText(r.deleteOn, true)}, 30
          days after the trip.
        </p>
        <div className="flex flex-wrap justify-end gap-2.5">
          <button type="button" className={outlined} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={filled} disabled={saving}>
            {saving ? 'Sending…' : 'Send answers'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
