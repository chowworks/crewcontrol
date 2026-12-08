import { nextPaymentNumber } from './trip-types'

describe('nextPaymentNumber (issue #154)', () => {
  const schedule = [
    { dueOn: null, amountCents: 40000 },
    { dueOn: null, amountCents: 40000 },
    { dueOn: null, amountCents: 60000 },
  ]
  it('is the first payment that what was paid and reported does not cover', () => {
    expect(nextPaymentNumber({ schedule, paidCents: 0, pendingCents: 0 })).toBe(1)
    expect(nextPaymentNumber({ schedule, paidCents: 40000, pendingCents: 0 })).toBe(2)
    expect(nextPaymentNumber({ schedule, paidCents: 40000, pendingCents: 40000 })).toBe(3)
    expect(nextPaymentNumber({ schedule, paidCents: 140000, pendingCents: 0 })).toBe(3)
  })
})
