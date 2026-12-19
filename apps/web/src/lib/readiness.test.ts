import { describe, expect, it } from 'vitest'
import { readinessOf } from './readiness'

const draft = {
  photos: [],
  startDate: '2027-06-10',
  endDate: '2027-06-13',
  collectsPayments: true,
  costPerPersonCents: 120000,
  installmentCount: 2,
  paymentDueDates: ['2027-01-15'],
  paymentMethods: [],
  maxGuests: null,
  joinMode: 'accept_first' as const,
  refundPolicy: 'spot_filled' as const,
  paymentReminderDays: 3,
}

describe('readinessOf', () => {
  it('lists what a draft is missing, in order', () => {
    const r = readinessOf(draft)
    expect(r.missing.map((i) => i.key)).toEqual(['cover', 'plan', 'ways'])
    expect(r.doneCount).toBe(2)
    expect(r.needed).toHaveLength(5)
  })

  it('counts the plan done once every payment has a due date', () => {
    const r = readinessOf({ ...draft, paymentDueDates: ['2027-01-15', '2027-04-15'] })
    expect(r.missing.map((i) => i.key)).not.toContain('plan')
  })

  it('leaves payment items out on a trip that does not collect payments', () => {
    const r = readinessOf({ ...draft, collectsPayments: false, costPerPersonCents: 0 })
    expect(r.needed.map((i) => i.key)).toEqual(['cover', 'dates'])
    expect(r.check.map((i) => i.key)).toEqual(['joinMode', 'spots'])
  })

  it('names the ways to pay once, by their names', () => {
    const r = readinessOf({
      ...draft,
      paymentMethods: [
        { kind: 'zelle', label: '', handle: 'dana@example.com' },
        { kind: 'zelle', label: '', handle: '555-0100' },
        { kind: 'custom', label: 'Cash at dinner', handle: 'Hand it to me' },
      ],
    })
    expect(r.needed.find((i) => i.key === 'ways')?.line).toBe('Zelle, Cash at dinner')
  })
})
