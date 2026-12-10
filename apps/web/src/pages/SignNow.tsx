import type { JoinView, MyGuest } from '@cc/types'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useToast } from '@/components/Toast'
import { ApiError, api } from '@/lib/api'

const input =
  'rounded-[10px] border border-[#5B6B80] bg-white px-3.5 py-3 text-base font-normal text-ink focus:outline-none focus:ring-2 focus:ring-royal'
const primary =
  'min-h-[52px] rounded-xl bg-royal px-5 text-[17px] font-semibold text-white hover:bg-royal-dark'

const sameName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * Someone who took a spot as an organizer and was then removed from the trip's People screen (MyGuest.mustSign) signs
 * the trip agreement to keep it, the next time they open the trip (owner's decision, 2026-12-10). It takes the place of
 * their payment details until they sign: no signature, no nudges. The agreement is the one at their room's price.
 */
export function SignNow({
  view,
  me,
  onChange,
}: {
  view: JoinView
  me: MyGuest
  onChange: (v: JoinView) => void
}) {
  const { trip, termsOfUse } = view
  const termsAsked = !termsOfUse.accepted
  const toast = useToast()
  const name = `${me.firstName} ${me.lastName}`.trim()
  const agreement = (
    view.roomAgreements.find((r) => r.roomId === me.roomId && !r.wholeRoom) ?? view
  ).agreement
  const [typedName, setTypedName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const agreementRef = useRef<HTMLDivElement>(null)
  const [readTo, setReadTo] = useState<string | null>(null)
  const readAll = readTo === agreement.textHash
  const checkRead = () => {
    const el = agreementRef.current
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReadTo(agreement.textHash)
  }
  useEffect(() => {
    const el = agreementRef.current
    if (!el) return
    checkRead()
    const watch = new ResizeObserver(checkRead)
    watch.observe(el)
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agreement.textHash])

  const problems: { typedName?: string; agreed?: string; terms?: string } = {}
  if (!typedName.trim()) problems.typedName = 'Type your full name to sign.'
  else if (!sameName(typedName, name)) problems.typedName = `Type your full name, ${name}.`
  if (!readAll) problems.agreed = 'Scroll to the end of the trip agreement first.'
  else if (!agreed) problems.agreed = 'Tick this to sign.'
  if (termsAsked && !termsAccepted) problems.terms = 'Tick this to sign.'
  const shown = tried ? problems : {}

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setTried(true)
    if (Object.keys(problems).length > 0) {
      if (!readAll) agreementRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    setBusy(true)
    setError(null)
    try {
      const v = await api.signNow(trip.slug, {
        typedName,
        agreed: true,
        agreementHash: agreement.textHash,
        ...(termsAsked ? { termsVersion: termsOfUse.version, termsAgreed: true } : {}),
      })
      onChange(v)
      toast({ text: 'Signed. Your spot is kept.' })
    } catch (err) {
      setError(
        err instanceof ApiError && err.status !== 500
          ? err.message
          : "That didn't go through. Please try again."
      )
      // The trip changed under them: show the agreement as it is now, to be read again.
      if (err instanceof ApiError && err.status === 409) {
        setAgreed(false)
        api
          .getJoin(trip.slug)
          .then(onChange)
          .catch(() => undefined)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-extrabold">Sign the trip agreement to keep your spot</h2>
        <p className="text-body">
          You’re not running this trip anymore, so you’re on it as a guest now. Sign the trip
          agreement like the rest of the crew. Then you’ll see how to pay {trip.organizerName}.
        </p>
      </div>
      {(error || (tried && Object.keys(problems).length > 0)) && (
        <p role="alert" className="font-semibold text-[#B42318]">
          {error ?? 'Fix the fields marked below.'}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-extrabold">The trip agreement</h3>
        <div
          tabIndex={0}
          aria-label="The trip agreement"
          ref={agreementRef}
          onScroll={checkRead}
          className="max-h-80 overflow-y-auto whitespace-pre-line rounded-xl bg-ground p-4 text-[15px] text-body focus:outline-none focus:ring-2 focus:ring-royal"
        >
          {agreement.text}
        </div>
        <p
          id="sign-now-read"
          role="status"
          className={`text-sm font-semibold ${readAll ? 'text-royal' : 'text-muted'}`}
        >
          {readAll
            ? '✓ You’ve read to the end of the trip agreement.'
            : '↓ Scroll to the end of the trip agreement to sign.'}
        </p>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Type your full name to sign
        <input
          className={input}
          value={typedName}
          onChange={(e) => setTypedName(e.target.value)}
          maxLength={120}
          autoComplete="off"
        />
        {shown.typedName && <span className="font-semibold text-[#B42318]">{shown.typedName}</span>}
      </label>
      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={agreed}
          aria-describedby="sign-now-read"
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-royal"
        />
        <span>
          {shown.agreed && (
            <span className="block font-semibold text-[#B42318]">{shown.agreed}</span>
          )}
          I agree to the trip agreement above.
        </span>
      </label>
      {termsAsked && (
        <div className="flex flex-col">
          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-royal"
            />
            <span>
              {shown.terms && (
                <span className="block font-semibold text-[#B42318]">{shown.terms}</span>
              )}
              I agree to Travel HQ&apos;s Terms of Use and Privacy.
            </span>
          </label>
          <div className="flex gap-4 pl-8 text-sm">
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center font-semibold text-royal underline"
            >
              Read the Terms of Use
            </a>
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center font-semibold text-royal underline"
            >
              Privacy
            </a>
          </div>
        </div>
      )}
      <p className="text-sm text-muted">
        You&apos;re signing electronically. You can ask {trip.organizerName} for a paper copy
        instead.
      </p>
      <button
        type="submit"
        aria-disabled={busy}
        className={`${primary} ${busy ? 'opacity-60' : ''}`}
      >
        {busy ? 'Signing…' : 'Sign'}
      </button>
    </form>
  )
}
