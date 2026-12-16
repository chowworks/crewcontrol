import { api } from '@/lib/api'

/**
 * The Home Screen badge (owner's ask, 2026-12-15): Travel HQ added to a phone's Home Screen shows the red count of what
 * needs you on its icon, as the account menu does, and a notification when something new comes in. iPhones give a
 * web page a badge and push only once it is opened from the Home Screen, and only after the person allows
 * notifications. public/sw.js receives the pushes; the API sends them (BadgeService).
 */

/** Opened from the Home Screen, as its own app, not in a browser tab. */
export function isHomeScreenApp(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** This browser can take pushes and show a badge. */
export function canBadge(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function registerServiceWorker() {
  if ('serviceWorker' in navigator)
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
}

/** Sets the icon's badge to `count` (0 clears it). Quietly does nothing where badges aren't offered. */
export function setIconBadge(count: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (n: number) => Promise<void>
    clearAppBadge?: () => Promise<void>
  }
  if (count > 0) void nav.setAppBadge?.(count).catch(() => undefined)
  else void nav.clearAppBadge?.().catch(() => undefined)
}

async function subscription(): Promise<PushSubscription | null> {
  if (!canBadge()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Whether this phone has the badge on. */
export async function badgeIsOn(): Promise<boolean> {
  return Notification.permission === 'granted' && (await subscription()) !== null
}

/** Asks to allow notifications, signs this phone up and tells the API. Throws a reason the person can act on. */
export async function turnBadgeOn(): Promise<void> {
  const { publicKey } = await api.badgeKey()
  if (!publicKey) throw new Error('The badge isn’t available yet.')
  const allowed = await Notification.requestPermission()
  if (allowed !== 'granted')
    throw new Error(
      'Notifications are off for Travel HQ. Turn them on in Settings, Notifications, Travel HQ, then try again.'
    )
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: fromBase64Url(publicKey),
    }))
  const { total } = await api.badgeOn(sub.toJSON())
  setIconBadge(total)
}

export async function turnBadgeOff(): Promise<void> {
  const sub = await subscription()
  if (sub) {
    await api.badgeOff(sub.endpoint)
    await sub.unsubscribe()
  }
  setIconBadge(0)
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = (text + '='.repeat((4 - (text.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}
