import { describe, expect, it } from 'vitest'
import { parseInline, parseRichText } from '@cc/types'

const text = (t: string) => ({ kind: 'text', text: t })

describe('parseRichText', () => {
  it('keeps every line break, so text written before formatting looks the same', () => {
    const blocks = parseRichText(
      'The plan:\n🥂 Friday: dinner\n🛏 Sunday: check-out\n\nSee you there'
    )
    expect(blocks).toEqual([
      {
        kind: 'paragraph',
        tight: false,
        lines: [[text('The plan:')], [text('🥂 Friday: dinner')], [text('🛏 Sunday: check-out')]],
      },
      { kind: 'paragraph', tight: false, lines: [[text('See you there')]] },
    ])
  })

  it('turns lines that start with a dash or a number into lists', () => {
    expect(parseRichText('Bring:\n- sunscreen\n* a hat\n\n2. Pay\n3. Pack')).toEqual([
      { kind: 'paragraph', tight: false, lines: [[text('Bring:')]] },
      { kind: 'bullets', tight: true, items: [[text('sunscreen')], [text('a hat')]] },
      { kind: 'numbers', tight: false, start: 2, items: [[text('Pay')], [text('Pack')]] },
    ])
  })

  it('reads nothing else as formatting', () => {
    expect(parseRichText('# Not a heading\n<b>hi</b>\n-no space\n2027.')).toEqual([
      {
        kind: 'paragraph',
        tight: false,
        lines: [
          [text('# Not a heading')],
          [text('<b>hi</b>')],
          [text('-no space')],
          [text('2027.')],
        ],
      },
    ])
  })
})

describe('parseInline', () => {
  it('reads bold, italic and links', () => {
    expect(parseInline('**Booked** and *paid*, see [the menu](https://example.com/menu)')).toEqual([
      { kind: 'bold', children: [text('Booked')] },
      text(' and '),
      { kind: 'italic', children: [text('paid')] },
      text(', see '),
      { kind: 'link', href: 'https://example.com/menu', children: [text('the menu')] },
    ])
  })

  it('leaves stars with spaces beside them alone', () => {
    expect(parseInline('a 5* hotel and a 4* resort, 2 * 3')).toEqual([
      text('a 5* hotel and a 4* resort, 2 * 3'),
    ])
  })

  it('keeps only web, email and phone links', () => {
    const spans = parseInline('[x](javascript:alert(1))')
    expect(spans.every((s) => s.kind === 'text')).toBe(true)
    expect(spans.map((s) => (s.kind === 'text' ? s.text : '')).join('')).toBe(
      '[x](javascript:alert(1))'
    )
    expect(parseInline('[call](tel:+15555550100)')).toEqual([
      { kind: 'link', href: 'tel:+15555550100', children: [text('call')] },
    ])
  })

  it('reads a line full of brackets quickly', () => {
    const started = Date.now()
    parseInline('['.repeat(20000) + '\\')
    parseInline('[\\](' + '[!](!'.repeat(20000))
    expect(Date.now() - started).toBeLessThan(500)
  })
})
