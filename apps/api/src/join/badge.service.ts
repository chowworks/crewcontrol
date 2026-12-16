import {
  BadRequestException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common'
import type { MyActions } from '../trips/trip-types'
import * as webpush from 'web-push'
import { runAsPerson, runAsSystem } from '../core/tenant-context'
import { MembershipsService } from '../memberships/memberships.service'
import { PrismaService } from '../prisma/prisma.service'
import { JoinService } from './join.service'

const MINUTE = 60 * 1000
/** How often the run counts: the badge and its notification come within minutes of something new. */
const EVERY = 5 * MINUTE

/** What the phone's browser hands over when it signs up for push. */
export interface PushSignup {
  endpoint: string
  p256dh: string
  auth: string
}

export function parsePushSignup(body: unknown): PushSignup {
  const b = (body ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  const text = (v: unknown, max: number) =>
    typeof v === 'string' && v.length > 0 && v.length <= max ? v : null
  const endpoint = text(b.endpoint, 1000)
  const p256dh = text(b.keys?.p256dh, 200)
  const auth = text(b.keys?.auth, 100)
  if (!endpoint || !endpoint.startsWith('https://') || !p256dh || !auth)
    throw new BadRequestException('That phone’s sign-up for the badge isn’t valid')
  return { endpoint, p256dh, auth }
}

/**
 * What the badge counts (owner's decision, 2026-12-16): payments due on trips they joined, for everyone; what needs
 * them on the trips they run (Trip Control's Actions, like a payment to confirm) only with the paid Home Screen badge.
 */
export function badgeActions(actions: MyActions, paid: boolean): MyActions {
  if (paid) return actions
  const items = actions.items.filter((i) => i.as === 'guest')
  return { total: items.reduce((n, i) => n + i.count, 0), items }
}

/** The notification that goes with a new count: what needs them, by trip. */
export function badgeMessage(actions: MyActions): { title: string; body: string; url: string } {
  const { total, items } = actions
  const title = total === 1 ? '1 thing needs you' : `${total} things need you`
  const body = items
    .map((i) => (i.as === 'guest' ? `A payment is due for ${i.name}` : `${i.name}: ${i.count}`))
    .join(' · ')
  return { title, body, url: items.length === 1 ? items[0].href : '/organize' }
}

/**
 * The red count on the Travel HQ icon of a phone's Home Screen (owner's ask, 2026-12-15). A phone that added Travel
 * HQ to its Home Screen turns the badge on from the account menu; every five minutes the API counts what needs each
 * person who did (the account menu's red count, `JoinService.myActions`, as that person) and, where the count went up
 * since that phone last showed it, pushes the new count. iPhones allow no silent push, so each one comes with a
 * notification. A lower count waits for the app to be opened, which sets the badge itself and tells the API what it
 * showed. Anyone can turn it on for payments they owe; trips they run count only with the paid feature (`badgeActions`).
 * A person whose membership ends goes back to the free count quietly. Without VAPID keys (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY) the badge can't be turned on and nothing is sent.
 */
@Injectable()
export class BadgeService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BadgeService.name)
  private timer?: NodeJS.Timeout

  constructor(
    private readonly prisma: PrismaService,
    private readonly join: JoinService,
    private readonly memberships: MembershipsService
  ) {}

  /** The key a phone signs up with, or null when this environment can't push. */
  publicKey(): string | null {
    return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
      ? process.env.VAPID_PUBLIC_KEY
      : null
  }

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return
    if (!this.publicKey()) return
    webpush.setVapidDetails(
      `mailto:${process.env.SUPPORT_EMAIL ?? 'support@travel-hq.app'}`,
      process.env.VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!
    )
    const tick = () => void this.run().catch((err) => this.logger.error(`Badge run failed: ${err}`))
    this.timer = setTimeout(() => {
      tick()
      this.timer = setInterval(tick, EVERY)
      this.timer.unref()
    }, MINUTE)
    this.timer.unref()
  }

  onModuleDestroy() {
    clearTimeout(this.timer)
    clearInterval(this.timer)
  }

  /** Turns the badge on for this phone, for the signed-in person (a phone someone else used before becomes theirs). */
  async signUp(userId: string, signup: PushSignup, total: number): Promise<void> {
    await runAsSystem(() =>
      this.prisma.pushSubscription.upsert({
        where: { endpoint: signup.endpoint },
        create: { userId, ...signup, badge: total },
        update: { userId, p256dh: signup.p256dh, auth: signup.auth, badge: total },
      })
    )
  }

  /** Turns the badge off for this phone. */
  async remove(userId: string, endpoint: string): Promise<void> {
    await runAsSystem(() =>
      this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })
    )
  }

  /** The app was opened and set the badge itself: the next push waits until the count goes above this. */
  async seen(userId: string, total: number): Promise<void> {
    await runAsSystem(() =>
      this.prisma.pushSubscription.updateMany({ where: { userId }, data: { badge: total } })
    )
  }

  /** What the badge counts for this person now. */
  async countFor(userId: string): Promise<MyActions> {
    const paid = await this.memberships.has(userId, 'home_screen_badge').catch(() => false)
    const all = await runAsPerson(userId, () => this.join.myActions({ userId, isAdmin: false }))
    return badgeActions(all, paid)
  }

  /** Pushes each phone whose person's count went up. Returns how many pushes went. */
  async run(send = webpush.sendNotification): Promise<number> {
    const phones = await runAsSystem(() => this.prisma.pushSubscription.findMany())
    const people = new Map<string, typeof phones>()
    for (const p of phones) people.set(p.userId, [...(people.get(p.userId) ?? []), p])
    let sent = 0
    for (const [userId, list] of people) {
      const actions = await this.countFor(userId).catch((err) => {
        this.logger.warn(`Badge count failed for one person: ${err}`)
        return null
      })
      if (!actions) continue
      for (const phone of list) {
        if (actions.total > phone.badge) {
          const payload = JSON.stringify({ badge: actions.total, ...badgeMessage(actions) })
          try {
            await send(
              { endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } },
              payload,
              { TTL: 12 * 60 * 60 }
            )
            sent++
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode
            // The phone turned notifications off or removed the app: its sign-up is gone for good.
            if (status === 404 || status === 410) {
              await runAsSystem(() =>
                this.prisma.pushSubscription.deleteMany({ where: { id: phone.id } })
              )
              continue
            }
            this.logger.warn(`Badge push failed (${status ?? 'no status'})`)
            continue
          }
        }
        if (actions.total !== phone.badge)
          await runAsSystem(() =>
            this.prisma.pushSubscription.update({
              where: { id: phone.id },
              data: { badge: actions.total },
            })
          )
      }
    }
    if (sent) this.logger.log(`Sent ${sent} badge push${sent === 1 ? '' : 'es'}`)
    return sent
  }
}
