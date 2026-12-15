import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog } from '@/components/Dialog'
import { PaidTag } from '@/components/PaidTag'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { AskDialog } from '@/pages/PaidFeaturesPage'
import { badgeIsOn, canBadge, isHomeScreenApp, turnBadgeOff, turnBadgeOn } from '@/lib/badge'

/**
 * Turning on the Home Screen badge (lib/badge.ts), from the account menu. In a browser tab it says how to add Travel HQ
 * to the Home Screen first; opened from there, it turns the badge on or off for this phone. A paid feature (owner's
 * decision, 2026-12-15): without it, the dialog says what it does and how to ask for early access.
 */
export function BadgeDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const app = isHomeScreenApp() && canBadge()
  const [on, setOn] = useState<boolean | null>(app ? null : false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paid, setPaid] = useState<boolean | null>(null)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    api.myFeatures().then(
      (f) => setPaid(f.features.some((x) => x.key === 'home_screen_badge' && x.has)),
      () => setPaid(false)
    )
  }, [])

  useEffect(() => {
    if (app) void badgeIsOn().then(setOn, () => setOn(false))
  }, [app])

  async function change(turnOn: boolean) {
    setBusy(true)
    setError(null)
    try {
      await (turnOn ? turnBadgeOn() : turnBadgeOff())
      setOn(turnOn)
      toast({ text: turnOn ? 'Badge turned on for this phone.' : 'Badge turned off.' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That didn’t work. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const filled =
    'inline-flex min-h-[44px] items-center justify-center rounded-xl bg-royal px-4 font-semibold text-white hover:brightness-110 disabled:opacity-60'
  const outlined =
    'inline-flex min-h-[44px] items-center justify-center rounded-xl border-[1.5px] border-royal px-4 font-semibold text-royal hover:bg-royal-pale disabled:opacity-60'

  if (asking) return <AskDialog feature="home_screen_badge" onClose={onClose} onSent={() => {}} />
  if (paid === null) return null
  if (!paid)
    return (
      <Dialog title="Badge on your Home Screen" onClose={onClose}>
        <div className="flex flex-col gap-4">
          <span className="self-start">
            <PaidTag locked />
          </span>
          <p className="text-[15px] leading-relaxed text-ink">
            A red count on the Travel HQ icon shows what needs you, and a notification tells you
            when something new comes in.
          </p>
          <p className="rounded-xl bg-royal-pale px-4 py-3 text-sm">
            The Home Screen badge is a paid feature, being tried by a few organizers first.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Link to="/organize/features" onClick={onClose} className={outlined}>
              See paid features
            </Link>
            <button type="button" onClick={() => setAsking(true)} className={filled}>
              Ask for early access
            </button>
          </div>
        </div>
      </Dialog>
    )

  return (
    <Dialog title="Badge on your Home Screen" onClose={onClose}>
      <span className="mb-3 self-start">
        <PaidTag />
      </span>
      {error && (
        <p role="alert" className="mb-3 font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      <p className="text-[15px] leading-relaxed text-ink">
        A red count on the Travel HQ icon shows what needs you, and a notification tells you when
        something new comes in.
      </p>
      {!app ? (
        <>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-[15px] leading-relaxed text-ink">
            <li>Open travel-hq.app on your iPhone, in Safari or Chrome.</li>
            <li>
              Tap Share, then <strong>Add to Home Screen</strong>.
            </li>
            <li>Open Travel HQ from your Home Screen, then come back here to turn the badge on.</li>
          </ol>
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={onClose} className={filled}>
              Got it
            </button>
          </div>
        </>
      ) : on === null ? null : on ? (
        <>
          <p className="mt-4 rounded-xl bg-royal-pale px-4 py-3 text-[15px] text-ink">
            The badge is on for this phone.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void change(false)}
              className={outlined}
            >
              Turn off
            </button>
            <button type="button" onClick={onClose} className={filled}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">
            Your phone asks to allow notifications next.
          </p>
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void change(true)}
              className={filled}
            >
              Turn on the badge
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
