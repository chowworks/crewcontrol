import type { ClerkService } from '../auth/clerk.service'
import type { EmailsService } from '../messaging/emails.service'
import type { PrismaService } from '../prisma/prisma.service'
import { TripsService } from './trips.service'

// When a gift is claimed (issue #124), its giver and the trip's owners get one email each.
describe('the gift claimed email', () => {
  function service(gift: { createdByUserId: string } | null) {
    const prisma = {
      guestInvite: {
        findUnique: jest.fn(async () => gift && { tripId: 'T', giverName: 'Simone', ...gift }),
      },
      tripMember: { findMany: jest.fn(async () => [{ userId: 'own1' }, { userId: 'org' }]) },
    }
    const people = new Map([
      ['org', { name: 'Simone Baptiste', email: 'simone@example.com' }],
      ['own1', { name: 'Nia Ford', email: 'NIA@example.com' }],
    ])
    const clerk = { people: jest.fn(async () => people) }
    const emails = { sendGiftClaimed: jest.fn(async () => undefined) }
    const s = new TripsService(
      prisma as unknown as PrismaService,
      clerk as unknown as ClerkService,
      emails as unknown as EmailsService
    )
    return { s, emails }
  }

  it('goes to the giver and each owner, once each', async () => {
    const { s, emails } = service({ createdByUserId: 'org' })
    await s.sendGiftClaimed('tok', 'Marcus Reed', 'Tulum', 'https://travel-hq.app')
    expect(emails.sendGiftClaimed).toHaveBeenCalledTimes(2)
    expect(emails.sendGiftClaimed).toHaveBeenCalledWith(
      {
        firstName: 'Simone',
        guestName: 'Marcus Reed',
        giverName: 'Simone',
        tripName: 'Tulum',
        link: 'https://travel-hq.app/organize/T/control',
      },
      'simone@example.com',
      'T'
    )
    expect(emails.sendGiftClaimed).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: 'Nia' }),
      'nia@example.com',
      'T'
    )
  })

  it('sends nothing for a gift it can’t find', async () => {
    const { s, emails } = service(null)
    await s.sendGiftClaimed('nope', 'Marcus Reed', 'Tulum', 'https://travel-hq.app')
    expect(emails.sendGiftClaimed).not.toHaveBeenCalled()
  })
})
