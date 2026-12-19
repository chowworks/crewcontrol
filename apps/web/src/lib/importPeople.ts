import type { ImportedPersonInput } from '@cc/types'

/**
 * Import people into Your people (owner's decision, 2026-12-18): a small list pasted or picked as a .csv file, read in
 * the browser. Spreadsheets save CSV; a paste from one is tab-separated. With a header row ("Name", "Email", "Phone",
 * or "First name" and "Last name") the columns go by it; without one, the cell with an @ is the email, a cell of
 * mostly digits the phone, and the rest the name.
 */

export interface ReadList {
  people: ImportedPersonInput[]
  /** One line per row that can't be imported, by its row number in the file. */
  problems: string[]
  /** The same email twice in the list: the first one is kept. */
  repeats: number
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Rows of cells, quotes and commas inside quotes kept, tabs used when the text has them and no commas. */
export function splitRows(text: string): string[][] {
  const body = text.replace(/^\ufeff/, '')
  const firstLine = body.split(/\r?\n/, 1)[0] ?? ''
  const sep = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && body[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

type Field = 'first' | 'last' | 'name' | 'email' | 'phone'

function headerField(h: string): Field | null {
  const s = h.toLowerCase().replace(/[^a-z]/g, '')
  if (/^(email|emailaddress|mail)$/.test(s)) return 'email'
  if (/^(first|firstname|givenname)$/.test(s)) return 'first'
  if (/^(last|lastname|surname|familyname)$/.test(s)) return 'last'
  if (/^(name|fullname)$/.test(s)) return 'name'
  if (/^(phone|phonenumber|mobile|cell|cellphone|mobilephone)$/.test(s)) return 'phone'
  return null
}

const looksLikePhone = (c: string) => /^[\d\s()+.-]{7,}$/.test(c) && /\d{3}/.test(c)

function splitName(name: string): { firstName: string; lastName: string } {
  const [first, ...rest] = name.split(/\s+/).filter(Boolean)
  return { firstName: first ?? '', lastName: rest.join(' ') }
}

export function readPeopleList(text: string): ReadList {
  const rows = splitRows(text)
  const fields = rows[0]?.map(headerField) ?? []
  const hasHeader = fields.includes('email')
  const people: ImportedPersonInput[] = []
  const problems: string[] = []
  const seen = new Set<string>()
  let repeats = 0
  rows.forEach((cells, i) => {
    if (hasHeader && i === 0) return
    const line = i + 1
    const get = (f: Field) => cells[fields.indexOf(f)] ?? ''
    let person: ImportedPersonInput
    if (hasHeader) {
      const name =
        get('first') || get('last')
          ? { firstName: get('first'), lastName: get('last') }
          : splitName(get('name'))
      person = { ...name, email: get('email'), phone: get('phone') }
    } else {
      const email = cells.find((c) => c.includes('@')) ?? ''
      const phone = cells.find((c) => c !== email && looksLikePhone(c)) ?? ''
      const rest = cells.filter((c) => c !== email && c !== phone && c !== '')
      const name =
        rest.length >= 2 ? { firstName: rest[0], lastName: rest[1] } : splitName(rest[0] ?? '')
      person = { ...name, email, phone }
    }
    person.email = person.email.toLowerCase()
    if (!person.email) problems.push(`Row ${line} has no email.`)
    else if (!EMAIL.test(person.email))
      problems.push(`Row ${line}: “${person.email}” isn’t an email.`)
    else if (seen.has(person.email)) repeats++
    else {
      seen.add(person.email)
      people.push({
        firstName: person.firstName.slice(0, 80),
        lastName: person.lastName.slice(0, 80),
        email: person.email,
        phone: person.phone.slice(0, 40),
      })
    }
  })
  return { people, problems, repeats }
}
