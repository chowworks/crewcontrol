import { BadRequestException } from '@nestjs/common'
import { render } from '../messaging/email-template'
import { EMAIL_KINDS } from '../messaging/email-defaults'
import { parseImportRows, parsePeopleInvite } from './your-people.controller'
import { foldPeople, guestStatus, pastTrip } from './your-people.service'

const at = (d: string) => new Date(`${d}T12:00:00Z`)
const trip = (
  tripId: string,
  status: 'accepted' | 'interested' | 'pending',
  startDate = '2027-06-12'
) => ({
  tripId,
  tripName: tripId === 'A' ? 'Aruba' : 'Tulum',
  startDate,
  status,
})

describe('Your people (issue #183)', () => {
  it('names where a guest stands in Trip Control’s words', () => {
    const g = { status: 'approved', droppedOutAt: null, waitlistedAt: null }
    expect(guestStatus(g)).toBe('accepted')
    expect(guestStatus({ ...g, status: 'declined', droppedOutAt: new Date() })).toBe('dropped_out')
    expect(guestStatus({ ...g, status: 'interested' })).toBe('pending')
    expect(guestStatus({ ...g, status: 'interested', waitlistedAt: new Date() })).toBe('waitlist')
    expect(guestStatus({ ...g, status: 'declined' })).toBe('declined')
  })

  it('shows someone on two trips once, with their latest name and phone, newest trip first', () => {
    const people = foldPeople([
      {
        email: 'Kendra.Lane@example.com',
        firstName: 'Kendra',
        lastName: 'Lane',
        phone: '(555) 010-0101',
        at: at('2026-01-01'),
        trip: trip('A', 'accepted', '2026-03-01'),
      },
      {
        email: 'kendra.lane@example.com ',
        firstName: 'Kendra',
        lastName: 'Lane-Moore',
        phone: '',
        at: at('2026-11-01'),
        trip: trip('T', 'interested'),
      },
      {
        email: 'marcus@example.com',
        firstName: 'Marcus',
        lastName: 'Reyes',
        phone: '(555) 010-0102',
        at: at('2026-02-01'),
        trip: trip('A', 'pending', '2026-03-01'),
      },
    ])
    expect(people).toHaveLength(2)
    const kendra = people.find((p) => p.id === 'kendra.lane@example.com')!
    expect(kendra.lastName).toBe('Lane-Moore')
    expect(kendra.phone).toBe('(555) 010-0101')
    expect(kendra.trips.map((t) => `${t.tripName}: ${t.status}`)).toEqual([
      'Tulum: interested',
      'Aruba: accepted',
    ])
  })

  it('counts a trip once, the guest row winning over the Interested list', () => {
    const [p] = foldPeople([
      {
        email: 'dana@example.com',
        firstName: 'Dana',
        lastName: 'Reyes',
        phone: '',
        at: at('2026-01-01'),
        trip: trip('T', 'interested'),
      },
      {
        email: 'dana@example.com',
        firstName: 'Dana',
        lastName: 'Reyes',
        phone: '',
        at: at('2026-02-01'),
        trip: trip('T', 'accepted'),
      },
    ])
    expect(p.trips).toEqual([trip('T', 'accepted')])
  })

  it('names a trip they went on in the footer, before one they only asked about', () => {
    expect(pastTrip([trip('T', 'interested'), trip('A', 'accepted', '2026-03-01')])).toBe('Aruba')
    expect(pastTrip([trip('T', 'pending')])).toBe('Tulum')
  })

  it('marks someone whose emails bounced on any trip, so they are never invited', () => {
    const [p] = foldPeople([
      {
        email: 'b@example.com',
        firstName: 'B',
        lastName: '',
        phone: '',
        at: at('2026-01-01'),
        trip: trip('A', 'accepted'),
        emailProblem: 'bounced',
      },
      {
        email: 'b@example.com',
        firstName: 'B',
        lastName: '',
        phone: '',
        at: at('2026-02-01'),
        trip: trip('T', 'interested'),
      },
    ])
    expect(p.cantEmail).toBe(true)
  })

  it('takes a trip and up to 100 emails to invite', () => {
    expect(parsePeopleInvite({ tripId: 'T', emails: ['a@example.com'] })).toEqual({
      tripId: 'T',
      emails: ['a@example.com'],
    })
    expect(() => parsePeopleInvite({ emails: ['a@example.com'] })).toThrow(BadRequestException)
    expect(() => parsePeopleInvite({ tripId: 'T', emails: [] })).toThrow(/Tick at least one/)
    const many = Array.from({ length: 101 }, (_, i) => `p${i}@example.com`)
    expect(() => parsePeopleInvite({ tripId: 'T', emails: many })).toThrow(/up to 100/)
    expect(() => parsePeopleInvite({ tripId: 'T', emails: [3] })).toThrow(BadRequestException)
  })

  it('invites someone with the trip page and their own Stop invites link', () => {
    const kind = EMAIL_KINDS.find((k) => k.kind === 'people_invite')!
    const out = render(kind, {
      peopleInvite: {
        firstName: 'Dana',
        organizerName: 'Nia Brooks',
        tripName: 'Tulum 40th',
        dates: 'Jun 12 – 19, 2027',
        link: 'https://travel-hq.app/t/tulum-40th-2027',
        pastTripName: 'Aruba Crew Getaway 2028',
      },
      stopLink: 'https://travel-hq.app/stop-invites/abc',
    })
    expect(out.subject).toBe('[Travel HQ] Nia Brooks invited you: Tulum 40th')
    expect(out.text).toContain('Nia Brooks is putting together Tulum 40th, Jun 12 – 19, 2027')
    expect(out.html).toContain('https://travel-hq.app/t/tulum-40th-2027')
    expect(out.html).toContain('https://travel-hq.app/stop-invites/abc')
    expect(out.html).toContain('because you joined or asked about Aruba Crew Getaway 2028')
    expect(out.html).toContain('Stop invites from Nia Brooks')
    expect(out.text).not.toContain('$')
  })

  it('keeps someone imported on the list, marked imported, with the name they gave on a trip', () => {
    const [p] = foldPeople([
      {
        email: 'jo@example.com',
        firstName: 'Jo',
        lastName: 'Imported',
        phone: '',
        at: new Date(0),
        trip: null,
      },
    ])
    expect(p).toMatchObject({ email: 'jo@example.com', imported: true, trips: [] })
    const [q] = foldPeople([
      {
        email: 'jo@example.com',
        firstName: 'Jo',
        lastName: 'Imported',
        phone: '',
        at: new Date(0),
        trip: null,
      },
      {
        email: 'jo@example.com',
        firstName: 'Joanna',
        lastName: 'Reyes',
        phone: '555-0101',
        at: at('2026-03-01'),
        trip: trip('A', 'accepted'),
      },
    ])
    expect(q).toMatchObject({ firstName: 'Joanna', imported: true })
    expect(q.trips).toHaveLength(1)
  })

  it('takes up to 50 imported people, each with a real email', () => {
    expect(
      parseImportRows({ people: [{ firstName: ' Jo ', email: 'JO@Example.com ', phone: 5 }] })
    ).toEqual([{ firstName: 'Jo', lastName: '', email: 'jo@example.com', phone: '' }])
    expect(() => parseImportRows({ people: [] })).toThrow(/at least one/)
    expect(() => parseImportRows({ people: [{ email: 'not an email' }] })).toThrow(/Row 1/)
    const many = Array.from({ length: 51 }, (_, i) => ({ email: `p${i}@example.com` }))
    expect(() => parseImportRows({ people: many })).toThrow(/Request an import/)
  })

  it('says why an imported person got an invite, with no trip of theirs to name', () => {
    const kind = EMAIL_KINDS.find((k) => k.kind === 'people_invite')!
    const out = render(kind, {
      peopleInvite: {
        firstName: 'Jo',
        organizerName: 'Nia Brooks',
        tripName: 'Tulum 40th',
        dates: 'Jun 12 – 19, 2027',
        link: 'https://travel-hq.app/t/tulum-40th-2027',
        pastTripName: '',
      },
      stopLink: 'https://travel-hq.app/stop-invites/abc',
    })
    expect(out.html).toContain('because Nia Brooks added you to their list on Travel HQ')
    expect(out.html).not.toContain('asked about ,')
  })
})
