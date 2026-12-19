import { describe, expect, it } from 'vitest'
import { readPeopleList, splitRows } from './importPeople'

describe('Import people (issue #183)', () => {
  it('reads a spreadsheet saved as CSV, by its header row', () => {
    const r = readPeopleList(
      '\ufeffFirst name,Last name,Email,Phone\r\nJo,Reyes,JO@example.com,555-010-1234\r\n"Ana, Jr.",Cruz,ana@example.com,\r\n'
    )
    expect(r.people).toEqual([
      { firstName: 'Jo', lastName: 'Reyes', email: 'jo@example.com', phone: '555-010-1234' },
      { firstName: 'Ana, Jr.', lastName: 'Cruz', email: 'ana@example.com', phone: '' },
    ])
    expect(r.problems).toEqual([])
  })

  it('splits a single Name column into first and last', () => {
    const r = readPeopleList('Name\tEmail\nMaya De La Cruz\tmaya@example.com')
    expect(r.people[0]).toMatchObject({ firstName: 'Maya', lastName: 'De La Cruz' })
  })

  it('reads a list with no header by what each cell looks like', () => {
    const r = readPeopleList('Kai Brooks, kai@example.com, (555) 010-2222\nlee@example.com')
    expect(r.people).toEqual([
      { firstName: 'Kai', lastName: 'Brooks', email: 'kai@example.com', phone: '(555) 010-2222' },
      { firstName: '', lastName: '', email: 'lee@example.com', phone: '' },
    ])
  })

  it('names every row it can’t import, and counts repeats once', () => {
    const r = readPeopleList(
      'Name,Email\nJo,jo@example.com\nAna,\nKai,kai at example\nJo again,JO@example.com'
    )
    expect(r.people).toHaveLength(1)
    expect(r.problems).toEqual(['Row 3 has no email.', 'Row 4: “kai at example” isn’t an email.'])
    expect(r.repeats).toBe(1)
  })

  it('drops blank lines', () => {
    expect(splitRows('a,b\n\n,\nc,d\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })
})
