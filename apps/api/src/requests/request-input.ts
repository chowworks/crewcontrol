import { BadRequestException } from '@nestjs/common'
import {
  REQUEST_ANSWER_MAX,
  REQUEST_CHOICE_MAX,
  REQUEST_CHOICES_MAX,
  REQUEST_NOTE_MAX,
  REQUEST_QUESTION_MAX,
  REQUEST_QUESTIONS_MAX,
  REQUEST_TITLE_MAX,
  type RequestAnswers,
  type RequestAudience,
  type RequestInput,
  type RequestQuestion,
  type RequestQuestionKind,
} from '../trips/trip-types'

// Checks what the organizer saves for a request and what a guest answers (issue #18). The screens say every problem
// beside its field first; these messages cover what they could not know.

const fields = (raw: unknown) =>
  (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const KINDS: RequestQuestionKind[] = ['text', 'place', 'datetime', 'choice']
const AUDIENCES: RequestAudience[] = ['accepted', 'joined']
const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/
const ID = /^[A-Za-z0-9_-]{1,40}$/

/** A real calendar day, YYYY-MM-DD. */
export function isDay(s: string): boolean {
  if (!DATE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

function question(raw: unknown, n: number): RequestQuestion {
  const f = fields(raw)
  const label = str(f.label)
  if (!label) throw new BadRequestException(`Write question ${n}`)
  if (label.length > REQUEST_QUESTION_MAX)
    throw new BadRequestException(`Keep question ${n} to ${REQUEST_QUESTION_MAX} characters`)
  const id = str(f.id)
  if (!ID.test(id)) throw new BadRequestException(`Question ${n} is missing its id`)
  const kind = f.kind as RequestQuestionKind
  if (!KINDS.includes(kind)) throw new BadRequestException(`Choose how question ${n} is answered`)
  let choices: string[] = []
  if (kind === 'choice') {
    choices = (Array.isArray(f.choices) ? f.choices : []).map(str).filter(Boolean)
    if (choices.length < 2) throw new BadRequestException(`Give question ${n} at least two choices`)
    if (choices.length > REQUEST_CHOICES_MAX)
      throw new BadRequestException(`Question ${n} can have up to ${REQUEST_CHOICES_MAX} choices`)
    if (choices.some((c) => c.length > REQUEST_CHOICE_MAX))
      throw new BadRequestException(`Keep each choice to ${REQUEST_CHOICE_MAX} characters`)
    if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length)
      throw new BadRequestException(`Question ${n} has the same choice twice`)
  }
  return { id, label, kind, choices, optional: f.optional === true }
}

/** What the organizer sends or saves. */
export function parseRequestInput(raw: unknown): RequestInput {
  const f = fields(raw)
  const title = str(f.title)
  if (!title) throw new BadRequestException('Give the request a title')
  if (title.length > REQUEST_TITLE_MAX)
    throw new BadRequestException(`Keep the title to ${REQUEST_TITLE_MAX} characters`)
  const note = str(f.note)
  if (note.length > REQUEST_NOTE_MAX)
    throw new BadRequestException(
      `Keep the note to ${REQUEST_NOTE_MAX.toLocaleString('en-US')} characters`
    )
  const audience = (f.audience ?? 'accepted') as RequestAudience
  if (!AUDIENCES.includes(audience)) throw new BadRequestException('Choose who answers')
  const dueDate = str(f.dueDate)
  if (!isDay(dueDate)) throw new BadRequestException('Choose the date to answer by')
  const sendOn = str(f.sendOn)
  if (sendOn && !isDay(sendOn)) throw new BadRequestException('Choose the day to send it')
  if (sendOn && dueDate < sendOn)
    throw new BadRequestException('The answer-by date is before the day it goes out')
  const list = Array.isArray(f.questions) ? f.questions : []
  if (list.length === 0) throw new BadRequestException('Add a question')
  if (list.length > REQUEST_QUESTIONS_MAX)
    throw new BadRequestException(`A request can have up to ${REQUEST_QUESTIONS_MAX} questions`)
  const questions = list.map((q, i) => question(q, i + 1))
  if (new Set(questions.map((q) => q.id)).size !== questions.length)
    throw new BadRequestException('Two questions have the same id')
  return { title, note, audience, dueDate, sendOn, questions }
}

/** The questions as stored (an ordered JSON list), read back leniently: anything malformed is left out. */
export function storedQuestions(raw: unknown): RequestQuestion[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((q) => {
    try {
      return [question(q, 0)]
    } catch {
      return []
    }
  })
}

/**
 * A guest's answers to the request's questions: every question not marked optional answered, each in its kind's form.
 * Answers to questions not on the request are dropped. Names the first problem by its question number.
 */
export function parseAnswers(raw: unknown, questions: RequestQuestion[]): RequestAnswers {
  const given = fields(fields(raw).answers)
  const out: RequestAnswers = {}
  questions.forEach((q, i) => {
    const n = i + 1
    const value = str(given[q.id])
    if (!value) {
      if (!q.optional) throw new BadRequestException(`Answer question ${n}`)
      return
    }
    if ((q.kind === 'text' || q.kind === 'place') && value.length > REQUEST_ANSWER_MAX)
      throw new BadRequestException(
        `Keep your answer to question ${n} to ${REQUEST_ANSWER_MAX} characters`
      )
    if (q.kind === 'datetime') {
      const m = DATE_TIME.exec(value)
      if (!m || !isDay(m[1]))
        throw new BadRequestException(`Pick a date and a time for question ${n}`)
    }
    if (q.kind === 'choice' && !q.choices.includes(value))
      throw new BadRequestException(`Pick one of the choices for question ${n}`)
    out[q.id] = value
  })
  return out
}
