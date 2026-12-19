import type { StopInvitesView } from '@cc/types'
import { BellOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { api } from '@/lib/api'

/**
 * Where "Stop invites from Nia" in an invite from Your people lands (issue #183). No sign-in: the link's secret names
 * the person and the organizer. Opening the page changes nothing (mail scanners open links); the button does, and the
 * same page lets invites come again. It stops only this organizer's invites, never emails about a trip they're on.
 */
export function StopInvitesPage() {
  const { token = '' } = useParams()
  const [view, setView] = useState<StopInvitesView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .getStopInvites(token)
      .then(setView)
      .catch(() => setError('This link doesn’t work any more.'))
  }, [token])

  async function set(stopped: boolean) {
    setBusy(true)
    setError(null)
    try {
      const next = await api.setStopInvites(view?.token ?? token, stopped)
      setView(next)
      // Stopping gives the link a new secret: only this page (and its new address) can undo it.
      if (next.token !== token) window.history.replaceState(null, '', `/stop-invites/${next.token}`)
    } catch {
      setError('That didn’t go through. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const filled =
    'inline-flex min-h-[48px] items-center rounded-xl bg-royal px-6 font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
  const outlined =
    'inline-flex min-h-[48px] items-center rounded-xl border border-royal px-6 font-semibold text-royal hover:bg-royal-pale disabled:opacity-60'

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="mx-auto flex max-w-[640px] items-center px-5 py-4">
        <Logo />
      </header>
      <main className="mx-auto flex max-w-[640px] flex-col gap-4 px-5 pb-12">
        <section className="mt-4 flex flex-col items-start gap-3 rounded-2xl bg-white p-6 shadow-card">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-royal-pale text-royal">
            <BellOff className="h-5 w-5" aria-hidden="true" />
          </span>
          {error && (
            <p role="alert" className="font-semibold text-[#B42318]">
              {error}
            </p>
          )}
          {!view ? (
            !error && <p className="text-body">Loading…</p>
          ) : view.stopped ? (
            <>
              <h1 className="text-2xl font-extrabold">Invites stopped</h1>
              <p className="text-body">
                You won’t get invites to {view.organizerName}’s trips any more. Emails about a trip
                you’re already on still come.
              </p>
              <button type="button" disabled={busy} onClick={() => set(false)} className={outlined}>
                Get invites again
              </button>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold">Stop invites from {view.organizerName}?</h1>
              <p className="text-body">
                You’ll stop getting invites to {view.organizerName}’s next trips. Emails about a
                trip you’re already on still come, and you can change your mind here any time.
              </p>
              <button type="button" disabled={busy} onClick={() => set(true)} className={filled}>
                Stop invites
              </button>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
