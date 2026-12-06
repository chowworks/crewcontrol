// "Get my gift video" (issue #147): the person a gift is for makes a short video of their reveal, in their browser, and
// saves it. On a phone the share sheet opens ("Save Video" puts it in Photos); elsewhere it downloads.
import { Clapperboard } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Dialog } from '@/components/Dialog'
import { useToast } from '@/components/Toast'
import { downloadBlob } from '@/lib/flyer'
import { canRecord, recordGiftVideo, videoFileName, type GiftVideoInput } from '@/lib/gift-video'

const filled =
  'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
const outlined =
  'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-royal bg-white px-5 font-semibold text-royal hover:bg-royal-pale'

/** The outlined button that opens the video dialog. */
export function GiftVideoButton({
  input,
  className = '',
}: {
  input: GiftVideoInput
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${outlined} ${className}`}>
        <Clapperboard className="h-5 w-5" aria-hidden="true" />
        Get my gift video
      </button>
      {/* On the page itself: the reveal's card moves as it appears, which would hold a dialog inside it. */}
      {open &&
        createPortal(
          <GiftVideoDialog input={input} onClose={() => setOpen(false)} />,
          document.body
        )}
    </>
  )
}

function GiftVideoDialog({
  input: given,
  onClose,
}: {
  input: GiftVideoInput
  onClose: () => void
}) {
  // What it shows is fixed when it opens: a note arriving meanwhile doesn't restart it.
  const [input] = useState(given)
  const toast = useToast()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [progress, setProgress] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(
    canRecord() ? null : 'This browser can’t make videos. Open your gift link in Safari or Chrome.'
  )

  // Makes it as soon as the dialog opens: the canvas plays it while it records.
  useEffect(() => {
    if (!canvas.current || !canRecord()) return
    const stop = new AbortController()
    let made: string | null = null
    recordGiftVideo(canvas.current, input, setProgress, stop.signal).then(
      (blob) => {
        const f = new File([blob], videoFileName(input.name, blob.type), { type: blob.type })
        made = URL.createObjectURL(f)
        setFile(f)
        setUrl(made)
      },
      () => !stop.signal.aborted && setError('Your video didn’t record. Try again.')
    )
    return () => {
      stop.abort()
      if (made) URL.revokeObjectURL(made)
    }
  }, [input])

  async function save() {
    if (!file) return
    const phone = window.matchMedia('(pointer: coarse)').matches
    if (phone && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        toast({ text: 'Shared your gift video.' })
      } catch {
        // Closing the share sheet is not a failure.
      }
      return
    }
    downloadBlob(file, file.name)
    toast({ text: 'Downloaded your gift video.' })
  }

  return (
    <Dialog title="Your gift video" onClose={onClose}>
      {error && (
        <p role="alert" className="mb-3 font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      <div className="mx-auto w-full max-w-[200px] overflow-hidden sm:max-w-[260px] rounded-2xl bg-royal">
        {url ? (
          <video
            src={url}
            controls
            playsInline
            autoPlay
            muted
            className="aspect-[9/16] w-full"
            aria-label="Your gift video"
          />
        ) : (
          <canvas
            ref={canvas}
            className="aspect-[9/16] w-full"
            aria-label="Your gift video, playing"
          />
        )}
      </div>
      {!error &&
        (url ? (
          <div className="mt-5 flex flex-col gap-3">
            <p className="text-body">
              Your video is ready. Save it and share it with whoever you like.
            </p>
            <button type="button" onClick={save} className={`${filled} self-start`}>
              Save video
            </button>
          </div>
        ) : (
          <div className="mt-5 flex flex-col gap-2">
            <p className="font-semibold">Making your video. Keep this open.</p>
            <div
              className="h-2 overflow-hidden rounded-full bg-royal-pale"
              role="progressbar"
              aria-label="Making your video"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div className="h-full bg-royal" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        ))}
    </Dialog>
  )
}
