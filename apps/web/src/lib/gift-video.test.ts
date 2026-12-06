import { describe, expect, it } from 'vitest'
import {
  leadLine,
  videoFileName,
  videoLength,
  videoPlan,
  wrapLines,
  type GiftVideoInput,
} from './gift-video'

const input: GiftVideoInput = {
  name: 'Taylor',
  giverName: 'Dana',
  occasion: 'birthday',
  note: 'Happy birthday! Your spot is covered.',
  notes: [
    { authorName: 'Marcus B.', body: 'See you on the deck.' },
    { authorName: 'Jordan P.', body: 'Pack the good sunscreen.' },
  ],
  trip: {
    name: 'MV Beach House 2027',
    destination: 'Martha’s Vineyard',
    startDate: '2027-06-18',
    endDate: '2027-06-21',
  },
}

describe('gift video plan', () => {
  it('plays the unwrap, the trip, the giver’s note, every crew note in order, then the end', () => {
    expect(videoPlan(input).map((s) => (s.kind === 'crew' ? `crew ${s.index}` : s.kind))).toEqual([
      'unwrap',
      'trip',
      'note',
      'crew 0',
      'crew 1',
      'end',
    ])
  })

  it('skips the note scene when the giver wrote none, and keeps every crew note', () => {
    const many = { ...input, note: '  ', notes: Array.from({ length: 9 }, () => input.notes[0]) }
    const plan = videoPlan(many)
    expect(plan.some((s) => s.kind === 'note')).toBe(false)
    expect(plan.filter((s) => s.kind === 'crew')).toHaveLength(9)
  })

  it('runs each scene straight after the last, about 15 seconds for a short gift', () => {
    const plan = videoPlan(input)
    plan.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(plan[i].end))
    expect(videoLength(plan)).toBeGreaterThan(14)
    expect(videoLength(plan)).toBeLessThan(20)
  })

  it('gives a long note more time, up to a limit', () => {
    const long = { ...input, notes: [{ authorName: 'A', body: 'word '.repeat(200) }] }
    const crew = videoPlan(long).find((s) => s.kind === 'crew')!
    expect(crew.end - crew.start).toBe(5)
  })
})

describe('wrapLines', () => {
  const measure = (s: string) => s.length

  it('breaks at spaces to fit the width, and keeps line breaks the writer typed', () => {
    expect(wrapLines('one two three four', 9, measure)).toEqual(['one two', 'three', 'four'])
    expect(wrapLines('a\nb c', 9, measure)).toEqual(['a', 'b c'])
  })

  it('keeps a word longer than the line whole', () => {
    expect(wrapLines('supercalifragilistic yes', 5, measure)).toEqual([
      'supercalifragilistic',
      'yes',
    ])
  })
})

describe('the words', () => {
  it('opens the trip card as the reveal does', () => {
    expect(leadLine(input)).toBe('Happy birthday, Taylor! You’re going to')
    expect(leadLine({ name: 'Sam', occasion: 'celebration' })).toBe(
      'Time to celebrate, Sam! You’re going to'
    )
  })

  it('names the file after the person, as MP4 or WebM', () => {
    expect(videoFileName('Taylor Reed', 'video/mp4')).toBe('taylor-reed-gift-video.mp4')
    expect(videoFileName('Zoë', 'video/webm')).toBe('zoe-gift-video.webm')
  })
})
