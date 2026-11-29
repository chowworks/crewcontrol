import { BadRequestException } from '@nestjs/common'
import type { RequestQuestion } from '../trips/trip-types'
import { openAnswers, sealAnswers } from './answer-crypto'
import { parseAnswers, parseRequestInput, storedQuestions } from './request-input'
import { asks, deleteOn, sendDue, whenText } from './requests.service'

const Q: RequestQuestion[] = [
  {
    id: 'where',
    label: 'Where should we pick you up?',
    kind: 'text',
    choices: [],
    optional: false,
  },
  {
    id: 'lands',
    label: 'When does your flight land?',
    kind: 'datetime',
    choices: [],
    optional: false,
  },
  { id: 'van', label: 'Which van?', kind: 'choice', choices: ['2 PM', '6 PM'], optional: true },
]
const input = {
  title: ' Pickup details ',
  note: '',
  audience: 'accepted',
  dueDate: '2027-01-15',
  questions: Q,
}

describe('requests to guests (issue #18)', () => {
  it('seals answers so the database never holds them, bound to their request and guest', () => {
    const sealed = sealAnswers({ where: 'Terminal 3' }, 'r1', 'g1')
    expect(sealed.startsWith('v1.')).toBe(true)
    expect(sealed).not.toContain('Terminal')
    expect(openAnswers(sealed, 'r1', 'g1')).toEqual({ where: 'Terminal 3' })
    // Copied onto another guest's row, it doesn't open.
    expect(() => openAnswers(sealed, 'r1', 'g2')).toThrow()
    // Two seals of the same answers differ (a fresh IV each time).
    expect(sealAnswers({ where: 'Terminal 3' }, 'r1', 'g1')).not.toBe(sealed)
  })

  it('checks what the organizer sends', () => {
    expect(parseRequestInput(input)).toMatchObject({
      title: 'Pickup details',
      audience: 'accepted',
    })
    expect(() => parseRequestInput({ ...input, title: '' })).toThrow('Give the request a title')
    expect(() => parseRequestInput({ ...input, questions: [] })).toThrow('Add a question')
    expect(() => parseRequestInput({ ...input, dueDate: '2027-02-30' })).toThrow('answer by')
    expect(() => parseRequestInput({ ...input, audience: 'everyone' })).toThrow(
      'Choose who answers'
    )
    expect(() =>
      parseRequestInput({ ...input, questions: [{ ...Q[2], choices: ['Only one'] }] })
    ).toThrow('at least two choices')
    expect(() =>
      parseRequestInput({ ...input, questions: [{ ...Q[2], choices: ['A', 'a'] }] })
    ).toThrow('the same choice twice')
    expect(() => parseRequestInput({ ...input, questions: [Q[0], Q[0]] })).toThrow('same id')
  })

  it('schedules a request for a later day, never after its answer-by date', () => {
    expect(parseRequestInput(input).sendOn).toBe('')
    expect(parseRequestInput({ ...input, sendOn: '2027-01-05' }).sendOn).toBe('2027-01-05')
    expect(() => parseRequestInput({ ...input, sendOn: '2027-02-30' })).toThrow(BadRequestException)
    expect(() => parseRequestInput({ ...input, sendOn: '2027-01-16' })).toThrow(
      'The answer-by date is before the day it goes out'
    )
    // 9 AM of its day on the trip's clock.
    const ny = 'America/New_York'
    expect(sendDue('2027-01-05', ny, new Date('2027-01-05T13:59:00Z'))).toBe(false) // 8:59 AM
    expect(sendDue('2027-01-05', ny, new Date('2027-01-05T14:00:00Z'))).toBe(true) // 9 AM
    expect(sendDue('2027-01-05', ny, new Date('2027-01-06T02:00:00Z'))).toBe(true) // 9 PM
    expect(sendDue('2027-01-05', ny, new Date('2027-01-05T03:00:00Z'))).toBe(false) // Jan 4, 10 PM
    expect(sendDue('2027-01-05', 'Pacific/Honolulu', new Date('2027-01-05T19:00:00Z'))).toBe(true)
  })

  it('takes a place question, answered in words', () => {
    const place: RequestQuestion = { ...Q[0], id: 'spot', kind: 'place' }
    expect(parseRequestInput({ ...input, questions: [place] }).questions[0].kind).toBe('place')
    expect(parseAnswers({ answers: { spot: 'Hotel Mar Caribe, Playa' } }, [place])).toEqual({
      spot: 'Hotel Mar Caribe, Playa',
    })
  })

  it('drops a malformed stored question rather than failing the page', () => {
    expect(storedQuestions([Q[0], { id: 'x' }, 'nope'])).toEqual([Q[0]])
  })

  it('needs every question answered unless the guest can skip it, each in its own form', () => {
    expect(parseAnswers({ answers: { where: ' T3 ', lands: '2027-02-11T13:15' } }, Q)).toEqual({
      where: 'T3',
      lands: '2027-02-11T13:15',
    })
    expect(() => parseAnswers({ answers: { lands: '2027-02-11T13:15' } }, Q)).toThrow(
      'Answer question 1'
    )
    expect(() => parseAnswers({ answers: { where: 'T3', lands: '2027-02-11' } }, Q)).toThrow(
      'date and a time for question 2'
    )
    expect(() =>
      parseAnswers({ answers: { where: 'T3', lands: '2027-02-11T13:15', van: '9 PM' } }, Q)
    ).toThrow('one of the choices')
    // An answer to a question that isn't on the request is left out.
    expect(
      parseAnswers({ answers: { where: 'T3', lands: '2027-02-11T13:15', other: 'x' } }, Q)
    ).not.toHaveProperty('other')
    expect(() =>
      parseAnswers({ answers: { where: 'x'.repeat(1001), lands: '2027-02-11T13:15' } }, Q)
    ).toThrow(BadRequestException)
  })

  it('asks accepted guests, or everyone who signed except the turned down and the waitlist', () => {
    const g = (status: string, waitlistedAt: Date | null = null) => ({ status, waitlistedAt })
    expect(asks(g('approved'), 'accepted')).toBe(true)
    expect(asks(g('interested'), 'accepted')).toBe(false)
    expect(asks(g('interested'), 'joined')).toBe(true)
    expect(asks(g('interested', new Date()), 'joined')).toBe(false)
    expect(asks(g('declined'), 'joined')).toBe(false)
  })

  it('deletes answers 30 days after the trip’s last day, and shows times in plain words', () => {
    expect(deleteOn('2027-02-15')).toBe('2027-03-17')
    expect(whenText('2027-02-11T13:15')).toBe('Feb 11, 2027 1:15 PM')
    expect(whenText('2027-02-11T00:05')).toBe('Feb 11, 2027 12:05 AM')
  })
})
