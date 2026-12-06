// A gifted guest's reveal as a video to keep (issue #147): drawn on a canvas and recorded in the browser, nothing uploaded.
// Phone-shaped (1080 × 1920), in the reveal's own look: the wrapped box and its lid popping off, the trip, the giver's
// note, then each of the crew's notes as a sticky note (owner's pick, 2026-12-06). No sound, and nothing about money.
import type { GiftOccasion } from '@cc/types'
import { dateRange } from './format'

/** What the video shows. */
export interface GiftVideoInput {
  name: string
  giverName: string
  occasion: GiftOccasion
  note: string
  notes: { authorName: string; body: string }[]
  trip: { name: string; destination: string; startDate: string; endDate: string }
}

export const WIDTH = 1080
export const HEIGHT = 1920
const FPS = 30

// The app's colours (tailwind.config.js): a canvas can't use the classes.
const C = {
  royal: '#5A2D91',
  royalDark: '#3F1E66',
  royalPale: '#F1ECF8',
  marigold: '#F2B33D',
  ink: '#0F1C2E',
  body: '#2D3748',
  white: '#FFFFFF',
  pink: '#F2A7C9',
  lavender: '#C9B6EC',
  peach: '#F7C59F',
  coral: '#F49A84',
}
const NOTE_COLORS = [C.marigold, C.pink, C.lavender, C.peach]
const TILTS = [-3, 2.5, -1.5, 3, -2.5, 1.5]
const DISPLAY = '"Bricolage Grotesque", sans-serif'
const TEXT = '"Instrument Sans", system-ui, sans-serif'

export type Scene =
  | { kind: 'unwrap'; start: number; end: number }
  | { kind: 'trip'; start: number; end: number }
  | { kind: 'note'; start: number; end: number }
  | { kind: 'crew'; start: number; end: number; index: number }
  | { kind: 'end'; start: number; end: number }

/** A longer note stays up longer: `min` seconds plus a little for each word, at most `max`. */
const readFor = (text: string, min: number, max: number) =>
  Math.min(max, min + text.trim().split(/\s+/).length * 0.12)

/** The scenes in order, with their times in seconds. A note scene only when the giver wrote one. */
export function videoPlan(input: GiftVideoInput): Scene[] {
  const scenes: Scene[] = []
  let t = 0
  const add = (scene: { kind: Scene['kind']; index?: number }, seconds: number) => {
    scenes.push({ ...scene, start: t, end: t + seconds } as Scene)
    t += seconds
  }
  add({ kind: 'unwrap' }, 3)
  add({ kind: 'trip' }, 3)
  if (input.note.trim()) add({ kind: 'note' }, readFor(input.note, 2.6, 6))
  input.notes.forEach((n, index) => add({ kind: 'crew', index }, readFor(n.body, 2.2, 5)))
  add({ kind: 'end' }, 2.6)
  return scenes
}

export const videoLength = (plan: Scene[]) => plan[plan.length - 1].end

/** `text` broken into lines no wider than `width`, as `measure` sizes them. A word too long for a line stays whole. */
export function wrapLines(text: string, width: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next) > width) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
  }
  return lines
}

/** The line over the trip's name, as on the reveal (GiftPage). */
export function leadLine(g: Pick<GiftVideoInput, 'name' | 'occasion'>) {
  if (g.occasion === 'birthday') return `Happy birthday, ${g.name}! You’re going to`
  if (g.occasion === 'celebration') return `Time to celebrate, ${g.name}! You’re going to`
  return `Surprise, ${g.name}! You’re going to`
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const easeOut = (v: number) => 1 - (1 - clamp(v)) ** 3
/** Overshoots a little, then settles: the sticky notes' pop. */
const pop = (v: number) => {
  const x = clamp(v)
  const s = 1.7
  return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Text in lines, centred or from the left; returns the y under the last line. */
function writeLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  lineHeight: number,
  align: CanvasTextAlign = 'center'
) {
  ctx.textAlign = align
  ctx.textBaseline = 'top'
  const lines = wrapLines(text, width, (s) => ctx.measureText(s).width)
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight))
  return y + lines.length * lineHeight
}

/** How many lines `text` takes at `width` in the current font. */
const count = (ctx: CanvasRenderingContext2D, text: string, width: number) =>
  wrapLines(text, width, (v) => ctx.measureText(v).width).length

/** The largest font size from `sizes` at which `text` fits in `lines` lines of `width`. */
function fitSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (size: number) => string,
  width: number,
  lines: number,
  sizes: number[]
) {
  for (const size of sizes) {
    ctx.font = font(size)
    if (wrapLines(text, width, (s) => ctx.measureText(s).width).length <= lines) return size
  }
  return sizes[sizes.length - 1]
}

/** The wrapped box (GiftArt's GiftBox, drawn the same way): `lid` from 0 (on) to 1 (flown off). */
function giftBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  lid: number
) {
  ctx.save()
  ctx.translate(cx - 90 * scale, cy - 80 * scale)
  ctx.scale(scale, scale)
  ctx.fillStyle = C.royalDark
  roundRect(ctx, 12, 62, 156, 94, 10)
  ctx.fill()
  ctx.fillStyle = C.marigold
  ctx.fillRect(78, 62, 24, 94)
  ctx.save()
  const l = easeOut(lid)
  ctx.globalAlpha = 1 - l
  ctx.translate(90 + 60 * l, 40 - 180 * l)
  ctx.rotate((35 * l * Math.PI) / 180)
  ctx.translate(-90, -40)
  ctx.fillStyle = '#7B57A7' // the royal lid with the reveal's white wash over it
  roundRect(ctx, 2, 28, 176, 38, 10)
  ctx.fill()
  ctx.fillStyle = C.marigold
  ctx.fillRect(78, 28, 24, 38)
  ctx.strokeStyle = C.marigold
  ctx.lineWidth = 9
  for (const [x, turn] of [
    [68, -18],
    [112, 18],
  ]) {
    ctx.save()
    ctx.translate(x, 18)
    ctx.rotate((turn * Math.PI) / 180)
    ctx.beginPath()
    ctx.ellipse(0, 0, 22, 13, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  roundRect(ctx, 81, 16, 18, 18, 6)
  ctx.fill()
  ctx.restore()
  ctx.restore()
}

const BALLOONS = [
  { x: 0.08, y: 0.1, color: C.pink },
  { x: 0.16, y: 0.36, color: C.marigold },
  { x: 0.86, y: 0.14, color: C.lavender },
  { x: 0.92, y: 0.42, color: C.coral },
]

function balloons(ctx: CanvasRenderingContext2D, t: number) {
  BALLOONS.forEach((b, i) => {
    const x = b.x * WIDTH
    const y = b.y * HEIGHT - 18 * Math.sin(t * 1.4 + i)
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x, y + 70)
    ctx.lineTo(x, y + 210)
    ctx.stroke()
    ctx.fillStyle = b.color
    ctx.beginPath()
    ctx.ellipse(x, y, 55, 70, 0, 0, Math.PI * 2)
    ctx.fill()
  })
}

// Confetti: the same pieces every time, as on the reveal.
const CONFETTI = (() => {
  let seed = 7
  const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  const colors = [C.marigold, C.pink, C.lavender, C.white, C.coral]
  return Array.from({ length: 90 }, (_, i) => ({
    x: r() * WIDTH,
    y: r() * HEIGHT,
    turn: r() * Math.PI * 2,
    spin: (r() - 0.5) * 6,
    fall: 260 + r() * 260,
    color: colors[i % colors.length],
  }))
})()

function confetti(ctx: CanvasRenderingContext2D, since: number) {
  if (since < 0 || since > 4) return
  ctx.save()
  ctx.globalAlpha = 0.9 * clamp(since * 3) * clamp(4 - since)
  for (const p of CONFETTI) {
    const y = ((p.y - 600 + since * p.fall) % (HEIGHT + 100)) - 50
    ctx.save()
    ctx.translate(p.x, y)
    ctx.rotate(p.turn + since * p.spin)
    ctx.fillStyle = p.color
    ctx.fillRect(-10, -16, 20, 32)
    ctx.restore()
  }
  ctx.restore()
}

/** Travel HQ's name at the foot of every frame. */
function signature(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.font = `600 34px ${DISPLAY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('Travel HQ', WIDTH / 2, HEIGHT - 70)
}

/** Draws the video at `t` seconds. */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  input: GiftVideoInput,
  plan: Scene[],
  t: number
) {
  const scene = plan.find((s) => t < s.end) ?? plan[plan.length - 1]
  const at = t - scene.start
  const birthday = input.occasion === 'birthday'
  ctx.fillStyle = C.royal
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  if (birthday) balloons(ctx, t)
  // Confetti bursts as the lid comes off, and again at the end.
  confetti(ctx, t - (plan[0].end - 0.8))
  confetti(ctx, t - plan[plan.length - 1].start)

  if (scene.kind === 'unwrap') {
    ctx.globalAlpha = easeOut(at * 2)
    ctx.fillStyle = C.marigold
    ctx.font = `600 58px ${DISPLAY}`
    writeLines(
      ctx,
      birthday ? `Happy birthday, ${input.name}!` : `${input.name},`,
      WIDTH / 2,
      470,
      900,
      70
    )
    ctx.fillStyle = C.white
    ctx.font = `800 88px ${DISPLAY}`
    writeLines(
      ctx,
      `${input.giverName} ${birthday ? 'got you something.' : 'sent you something.'}`,
      WIDTH / 2,
      560,
      900,
      100
    )
    ctx.globalAlpha = 1
    const shake = at > 1 && at < 1.7 ? Math.sin(at * 40) * 6 : 0
    giftBox(ctx, WIDTH / 2 + shake, 1180, 3.6, (at - 1.8) / 0.7)
  }

  if (scene.kind === 'trip') {
    const rise = easeOut(at / 0.6)
    const inner = WIDTH - 280
    ctx.font = `600 48px ${DISPLAY}`
    const lead = count(ctx, leadLine(input), inner)
    const size = fitSize(
      ctx,
      input.trip.name,
      (v) => `800 ${v}px ${DISPLAY}`,
      inner,
      3,
      [96, 84, 72, 60]
    )
    ctx.font = `800 ${size}px ${DISPLAY}`
    const name = count(ctx, input.trip.name, inner)
    const where = [dateRange(input.trip.startDate, input.trip.endDate), input.trip.destination]
      .filter(Boolean)
      .join(' · ')
    ctx.font = `500 42px ${TEXT}`
    const whereLines = count(ctx, where, inner)
    const height = 80 + lead * 62 + 20 + name * size * 1.1 + 30 + whereLines * 56 + 80
    const top = (HEIGHT - height) / 2 - 40 + 120 * (1 - rise)
    ctx.globalAlpha = rise
    ctx.fillStyle = C.white
    roundRect(ctx, 80, top, WIDTH - 160, height, 40)
    ctx.fill()
    ctx.fillStyle = C.royal
    ctx.font = `600 48px ${DISPLAY}`
    let y = writeLines(ctx, leadLine(input), 140, top + 80, inner, 62, 'left')
    ctx.fillStyle = C.ink
    ctx.font = `800 ${size}px ${DISPLAY}`
    y = writeLines(ctx, input.trip.name, 140, y + 20, inner, size * 1.1, 'left')
    ctx.fillStyle = C.body
    ctx.font = `500 42px ${TEXT}`
    writeLines(ctx, where, 140, y + 30, inner, 56, 'left')
    ctx.globalAlpha = 1
  }

  if (scene.kind === 'note') {
    const rise = easeOut(at / 0.5)
    const inner = WIDTH - 320
    const note = input.note.trim()
    const size = fitSize(ctx, note, (v) => `600 ${v}px ${DISPLAY}`, inner, 11, [64, 56, 48, 42, 36])
    ctx.font = `600 ${size}px ${DISPLAY}`
    const height = 100 + count(ctx, note, inner) * size * 1.3 + 100
    const top = Math.max(560, (HEIGHT - height) / 2 + 60) + 60 * (1 - rise)
    ctx.globalAlpha = rise
    ctx.fillStyle = C.white
    ctx.font = `800 72px ${DISPLAY}`
    writeLines(ctx, `A note from ${input.giverName}`, WIDTH / 2, top - 160, 900, 84)
    ctx.fillStyle = C.royalPale
    roundRect(ctx, 90, top, WIDTH - 180, height, 40)
    ctx.fill()
    ctx.fillStyle = C.ink
    ctx.font = `600 ${size}px ${DISPLAY}`
    writeLines(ctx, note, WIDTH / 2, top + 100, inner, size * 1.3)
    ctx.globalAlpha = 1
  }

  if (scene.kind === 'crew') {
    const n = input.notes[scene.index]
    ctx.fillStyle = C.white
    ctx.font = `800 80px ${DISPLAY}`
    writeLines(
      ctx,
      input.notes.length === 1 ? 'Your crew left you a note' : 'Your crew left you notes',
      WIDTH / 2,
      340,
      900,
      92
    )
    if (input.notes.length > 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.font = `500 40px ${TEXT}`
      ctx.fillText(`${scene.index + 1} of ${input.notes.length}`, WIDTH / 2, 450)
    }
    const quote = `“${n.body.trim()}”`
    const size = fitSize(
      ctx,
      quote,
      (v) => `600 ${v}px ${DISPLAY}`,
      720,
      12,
      [72, 64, 56, 48, 42, 36]
    )
    ctx.font = `600 ${size}px ${DISPLAY}`
    const height = 80 + count(ctx, quote, 720) * size * 1.25 + 40 + 50 + 70
    const s = pop(at / 0.55)
    ctx.save()
    ctx.translate(WIDTH / 2, 1060 + 60 * (1 - clamp(at / 0.55)))
    ctx.rotate((TILTS[scene.index % TILTS.length] * Math.PI) / 180)
    ctx.scale(0.8 + 0.2 * s, 0.8 + 0.2 * s)
    ctx.globalAlpha = clamp(at / 0.3)
    ctx.shadowColor = 'rgba(15,28,46,0.35)'
    ctx.shadowBlur = 40
    ctx.shadowOffsetY = 18
    ctx.fillStyle = NOTE_COLORS[scene.index % NOTE_COLORS.length]
    roundRect(ctx, -430, -height / 2, 860, height, 14)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = C.ink
    ctx.font = `600 ${size}px ${DISPLAY}`
    const end = writeLines(ctx, quote, -360, -height / 2 + 80, 720, size * 1.25, 'left')
    ctx.font = `600 40px ${TEXT}`
    writeLines(ctx, `— ${n.authorName}`, -360, end + 40, 720, 50, 'left')
    ctx.restore()
  }

  if (scene.kind === 'end') {
    ctx.globalAlpha = easeOut(at / 0.6)
    ctx.fillStyle = C.marigold
    ctx.font = `800 96px ${DISPLAY}`
    writeLines(ctx, 'See you on the trip!', WIDTH / 2, 700, 900, 110)
    ctx.fillStyle = C.white
    ctx.font = `600 56px ${DISPLAY}`
    const y = writeLines(ctx, input.trip.name, WIDTH / 2, 960, 900, 68)
    ctx.font = `500 42px ${TEXT}`
    writeLines(ctx, dateRange(input.trip.startDate, input.trip.endDate), WIDTH / 2, y + 20, 900, 56)
    ctx.globalAlpha = 1
  }
  signature(ctx)
}

/** The best video type this browser records: MP4 where it can (saves to a phone's photos), else WebM. */
export function videoType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? null
}

/** Whether this browser can make the video at all. */
export const canRecord = () =>
  videoType() !== null &&
  typeof HTMLCanvasElement !== 'undefined' &&
  'captureStream' in HTMLCanvasElement.prototype

/**
 * Plays the video on `canvas` in real time while recording it; `onProgress` gets 0 to 1. Resolves to the recording.
 * Stops early, without a file, when `signal` aborts.
 */
export async function recordGiftVideo(
  canvas: HTMLCanvasElement,
  input: GiftVideoInput,
  onProgress: (share: number) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const type = videoType()
  if (!type) throw new Error('This browser can’t make videos')
  await Promise.all(
    [`800 80px ${DISPLAY}`, `600 60px ${DISPLAY}`, `500 40px ${TEXT}`, `600 40px ${TEXT}`].map(
      (f) => document.fonts?.load(f).catch(() => null)
    )
  )
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser can’t make videos')
  const plan = videoPlan(input)
  const length = videoLength(plan)
  drawFrame(ctx, input, plan, 0)
  const stream = canvas.captureStream(FPS)
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () =>
      signal?.aborted
        ? reject(new Error('stopped'))
        : resolve(new Blob(chunks, { type: type.split(';')[0] }))
    recorder.onerror = () => reject(new Error('The video didn’t record'))
  })
  recorder.start(1000)
  const began = performance.now()
  await new Promise<void>((resolve) => {
    const frame = () => {
      const t = (performance.now() - began) / 1000
      if (signal?.aborted || t >= length) {
        drawFrame(ctx, input, plan, Math.min(t, length - 0.001))
        resolve()
        return
      }
      drawFrame(ctx, input, plan, t)
      onProgress(t / length)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  recorder.stop()
  stream.getTracks().forEach((track) => track.stop())
  onProgress(1)
  return done
}

/** The file to save: "taylor-gift-video.mp4". */
export function videoFileName(name: string, type: string) {
  const slug =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'my'
  return `${slug}-gift-video.${type.includes('mp4') ? 'mp4' : 'webm'}`
}
