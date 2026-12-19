import type { OrganizerTrip } from '@cc/types'
import { useEffect, useState } from 'react'
import { field } from '@/components/EditorParts'
import { fileSlug } from '@/lib/csv'
import { downloadBlob, instagramCaption, type FlyerFormat } from '@/lib/flyer'
import { drawFlyer } from '@/lib/flyer-draw'
import { Dialog } from './Dialog'
import { useFlyerSource } from './FlyerDialog'
import { useToast } from './Toast'

type Size = Extract<FlyerFormat, 'story' | 'post'>

const SIZES: { value: Size; label: string; size: string }[] = [
  { value: 'story', label: 'Story', size: '1080 × 1920 pixels' },
  { value: 'post', label: 'Post', size: '1080 × 1350 pixels' },
]

/**
 * Share to Instagram (issue #190): the flyer as a story or a feed post. Instagram lets no app post for someone, so
 * this copies what Instagram can't take from the share sheet (the link for a story's link sticker, or a post's
 * caption) and opens the phone's share sheet with the picture. On a computer the picture downloads instead.
 */
export function InstagramDialog({ trip, onClose }: { trip: OrganizerTrip; onClose: () => void }) {
  const [size, setSize] = useState<Size>('story')
  const { made, error } = useFlyerSource(trip)
  const [caption, setCaption] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const toast = useToast()

  useEffect(() => {
    if (made) setCaption(instagramCaption(made.facts))
  }, [made])

  // Made with the preview, so the tap can hand the file straight to the share sheet.
  useEffect(() => {
    if (!made) return
    const drawn = drawFlyer(made.facts, made.cover, size)
    let live = true
    let url: string | null = null
    drawn.toBlob((png) => {
      if (!png || !live) return
      url = URL.createObjectURL(png)
      setPreview(url)
      setFile(new File([png], `${fileSlug(trip.name)}-instagram-${size}.png`, { type: png.type }))
    }, 'image/png')
    return () => {
      live = false
      setFile(null)
      if (url) URL.revokeObjectURL(url)
    }
  }, [made, size, trip.name])

  async function share() {
    if (!file || !made) return
    setProblem(null)
    const text = size === 'story' ? made.facts.url : caption
    const copiedLine =
      size === 'story'
        ? 'Link copied: add it with the link sticker.'
        : 'Caption copied: paste it in your post.'
    // The copy starts before the share sheet, in the same tap: a phone opens either only straight from a tap.
    const copied = (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(
      () => true,
      () => false
    )
    const phone = window.matchMedia('(pointer: coarse)').matches
    if (phone && navigator.canShare?.({ files: [file] })) {
      const shared = navigator.share({ files: [file] })
      if (await copied) toast({ text: copiedLine })
      else setProblem(copyProblem(size))
      try {
        await shared
      } catch (e) {
        // Closing the share sheet is not a failure; a phone that wouldn't open it from this tap is.
        if (e instanceof DOMException && e.name === 'NotAllowedError')
          setProblem('Your phone didn’t open the share sheet. Tap Share to Instagram again.')
      }
      return
    }
    downloadBlob(file, file.name)
    const ok = await copied
    toast({ text: `Downloaded the ${size} image.${ok ? ` ${copiedLine}` : ''}` })
    if (!ok) setProblem(copyProblem(size))
  }

  return (
    <Dialog title="Share to Instagram" onClose={onClose}>
      {!trip.published ? (
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-body">
          Publish the trip first. The picture’s code and link open the trip page, so the page has to
          be up.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {(error || problem) && (
            <p role="alert" className="font-semibold text-[#B42318]">
              {error ?? problem}
            </p>
          )}
          <div role="radiogroup" aria-label="Instagram size" className="flex gap-2">
            {SIZES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={size === s.value}
                onClick={() => {
                  setSize(s.value)
                  setProblem(null)
                }}
                className={`min-h-[44px] flex-1 rounded-xl border px-3 py-2 font-semibold ${
                  size === s.value
                    ? 'border-royal bg-royal-pale text-royal'
                    : 'border-rule text-body hover:border-royal'
                }`}
              >
                {s.label}
                <span className="block text-sm font-normal text-muted">{s.size}</span>
              </button>
            ))}
          </div>
          <div className="flex justify-center rounded-2xl bg-ground p-4">
            {preview ? (
              <img
                src={preview}
                alt={`The Instagram ${size} for ${trip.name}`}
                className="max-h-[40vh] w-auto rounded-lg shadow-[0_8px_24px_rgba(15,28,46,0.18)]"
              />
            ) : (
              !error && (
                <div
                  aria-busy="true"
                  className={`flex ${size === 'story' ? 'aspect-[9/16]' : 'aspect-[4/5]'} h-[40vh] max-h-[360px] animate-pulse items-center justify-center rounded-lg bg-rule px-4 text-center font-semibold text-muted`}
                >
                  Making your picture…
                </div>
              )
            )}
          </div>
          {size === 'story' ? (
            <div className="rounded-xl bg-royal-pale px-4 py-3 text-body">
              <p>
                We copy the trip link for you. In your story, tap the sticker button, pick Link and
                paste it.
              </p>
              <p className="mt-1 select-all break-all font-semibold text-royal">
                {made?.facts.link}
              </p>
            </div>
          ) : (
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Caption (we copy it for you to paste in your post)
              <textarea
                className={`${field} min-h-[100px] font-normal`}
                value={caption}
                maxLength={2200}
                onChange={(e) => setCaption(e.target.value)}
              />
              <span className="font-normal text-muted">
                Instagram doesn’t make links in a caption tappable. A story’s link sticker does.
              </span>
            </label>
          )}
          <button
            type="button"
            onClick={share}
            disabled={!file}
            className="min-h-[44px] rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-50"
          >
            {preview ? 'Share to Instagram' : 'Making your picture…'}
          </button>
        </div>
      )}
    </Dialog>
  )
}

const copyProblem = (size: Size) =>
  size === 'story'
    ? 'Your browser didn’t let us copy the link. Copy it from the box above.'
    : 'Your browser didn’t let us copy the caption. Copy it from the box above.'
