import { BadRequestException } from '@nestjs/common'
import { emailKind, sampleFor } from '../messaging/email-defaults'
import { render } from '../messaging/email-template'
import { joinClosingDue } from '../reminders/reminder-plan'
import { tripChanges } from './trip-changes'
import { parseTripInput } from './trip-input'
import { closingTime, closingZone, joiningClosed, tripNow } from './trip-types'

// Joining closes on a time the organizer sets (issue #182).
const ny = { joinClosesAt: '2027-03-01T17:00', timeZone: 'America/New_York' }

describe('joining closes', () => {
  it('reads now on the trip’s own clock', () => {
    expect(tripNow('America/New_York', new Date('2027-03-01T21:59:00Z'))).toBe('2027-03-01T16:59')
    expect(tripNow('Asia/Tokyo', new Date('2027-03-01T21:59:00Z'))).toBe('2027-03-02T06:59')
  })

  it('closes at the organizer’s time there, not before, and never without one', () => {
    expect(joiningClosed(ny, new Date('2027-03-01T21:59:00Z'))).toBe(false)
    expect(joiningClosed(ny, new Date('2027-03-01T22:00:00Z'))).toBe(true)
    expect(joiningClosed({ ...ny, joinClosesAt: null }, new Date('2099-01-01'))).toBe(false)
  })

  it('reads the closing time on the zone the organizer picked, over the trip’s own', () => {
    // A Tulum trip (Cancún time) closing at 5:00 PM New York time: 22:00 UTC in winter.
    const picked = { ...ny, timeZone: 'America/Cancun', joinClosesZone: 'America/Los_Angeles' }
    expect(joiningClosed(picked, new Date('2027-03-02T00:59:00Z'))).toBe(false)
    expect(joiningClosed(picked, new Date('2027-03-02T01:00:00Z'))).toBe(true)
    expect(closingTime('2027-03-01T17:00', closingZone(picked))).toBe('Mon, Mar 1 at 5:00 PM PST')
  })

  it('writes the time as guests read it, with the zone', () => {
    expect(closingTime('2027-03-01T17:00', 'America/New_York')).toBe('Mon, Mar 1 at 5:00 PM EST')
    expect(closingTime('2027-07-04T09:30', 'America/New_York')).toBe('Sun, Jul 4 at 9:30 AM EDT')
  })

  it('reminds the Interested list from 3 days before until it closes', () => {
    expect(joinClosingDue(ny, new Date('2027-02-26T21:59:00Z'))).toBe(false)
    expect(joinClosingDue(ny, new Date('2027-02-26T22:00:00Z'))).toBe(true)
    expect(joinClosingDue(ny, new Date('2027-03-01T21:59:00Z'))).toBe(true)
    expect(joinClosingDue(ny, new Date('2027-03-01T22:00:00Z'))).toBe(false)
    expect(joinClosingDue({ ...ny, joinClosesAt: null }, new Date('2027-03-01'))).toBe(false)
  })

  const trip = {
    name: 'Aruba 2028',
    destination: 'Palm Beach, Aruba',
    startDate: '2028-04-13',
    endDate: '2028-04-18',
    organizerName: 'Nia',
    costPerPersonCents: 240000,
    installmentCount: 1,
    description: '',
    galleryTitle: '',
    paymentInstructions: '',
    showGuestNames: false,
    published: true,
    photos: [],
    highlights: [],
    keyDates: [],
  }

  it('takes a date and time before the trip starts, none when empty, and refuses anything else', () => {
    expect(parseTripInput(trip).joinClosesAt).toBeNull()
    expect(parseTripInput({ ...trip, joinClosesAt: '' }).joinClosesAt).toBeNull()
    expect(parseTripInput({ ...trip, joinClosesAt: '2028-03-01T17:00' }).joinClosesAt).toBe(
      '2028-03-01T17:00'
    )
    expect(
      parseTripInput({ ...trip, joinClosesAt: '2028-03-01T17:00', joinClosesZone: 'Europe/London' })
        .joinClosesZone
    ).toBe('Europe/London')
    // No closing time, no zone; a made-up zone is refused.
    expect(parseTripInput({ ...trip, joinClosesZone: 'Europe/London' }).joinClosesZone).toBeNull()
    expect(() =>
      parseTripInput({ ...trip, joinClosesAt: '2028-03-01T17:00', joinClosesZone: 'Mars/Base' })
    ).toThrow(BadRequestException)
    for (const bad of ['2028-03-01', '2028-03-01T17:00:00', 'soon', '2028-04-13T09:00'])
      expect(() => parseTripInput({ ...trip, joinClosesAt: bad })).toThrow(BadRequestException)
  })

  it('logs a changed closing time in the trip log, in words', () => {
    const before = { ...parseTripInput(trip), slug: 'aruba' }
    const after = { ...before, joinClosesAt: '2028-03-01T17:00' }
    expect(tripChanges(before, after)).toContainEqual({
      field: 'joinClosesAt',
      from: 'none',
      to: 'Wed, Mar 1 at 5:00 PM EST',
    })
  })

  it('emails “Joining closes soon” with the time and a stop link', () => {
    const k = emailKind('join_closing')!
    const out = render(k, sampleFor(k, 'can_pay'))
    expect(out.subject).toContain('Joining closes Fri, Feb 4 at 5:00 PM AST')
    expect(out.html).toContain('href="https://travel-hq.app/stop/sample"')
  })
})
