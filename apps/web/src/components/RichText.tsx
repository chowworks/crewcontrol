import { Fragment, useId, useState } from 'react'
import { parseRichText, type Inline } from '@cc/types'

/**
 * An organizer's own trip text with its formatting (parseRichText in @cc/types): paragraphs with their line breaks kept, lists,
 * bold, italic and links. Drawn as elements, never as HTML.
 */
export function RichText({
  text,
  className = '',
  dark = false,
}: {
  text: string
  className?: string
  /** On the trip page's dark purple box: white links and bullets. */
  dark?: boolean
}) {
  const marker = dark ? 'marker:text-white' : 'marker:text-royal'
  return (
    <div className={`flex flex-col break-words ${className}`}>
      {parseRichText(text).map((block, i) => {
        // A blank line before it leaves a line's space; a list right under its first line sits close.
        const space = i === 0 ? '' : block.tight ? 'mt-1' : 'mt-[1lh]'
        return block.kind === 'paragraph' ? (
          <p key={i} className={space}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Spans spans={line} dark={dark} />
              </Fragment>
            ))}
          </p>
        ) : block.kind === 'bullets' ? (
          <ul key={i} className={`flex list-disc flex-col gap-1 pl-6 ${marker} ${space}`}>
            {block.items.map((item, j) => (
              <li key={j}>
                <Spans spans={item} dark={dark} />
              </li>
            ))}
          </ul>
        ) : (
          <ol
            key={i}
            start={block.start}
            className={`flex list-decimal flex-col gap-1 pl-6 ${marker} ${space}`}
          >
            {block.items.map((item, j) => (
              <li key={j}>
                <Spans spans={item} dark={dark} />
              </li>
            ))}
          </ol>
        )
      })}
    </div>
  )
}

function Spans({ spans, dark }: { spans: Inline[]; dark: boolean }) {
  return (
    <>
      {spans.map((s, i) =>
        s.kind === 'text' ? (
          <Fragment key={i}>{s.text}</Fragment>
        ) : s.kind === 'bold' ? (
          <strong key={i} className={dark ? 'font-semibold' : 'font-semibold text-ink'}>
            <Spans spans={s.children} dark={dark} />
          </strong>
        ) : s.kind === 'italic' ? (
          <em key={i}>
            <Spans spans={s.children} dark={dark} />
          </em>
        ) : (
          <a
            key={i}
            href={s.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={`font-semibold underline underline-offset-2 [overflow-wrap:anywhere] ${dark ? 'text-white' : 'text-royal'}`}
          >
            <Spans spans={s.children} dark={dark} />
          </a>
        )
      )}
    </>
  )
}

// Each kind of formatting: what the organizer types, drawn below it the way guests see it.
const EXAMPLES: { what: string; typed: string }[] = [
  { what: 'Bullets', typed: "What's included:\n- Your room\n- Saturday's dinner" },
  { what: 'Numbered list', typed: '1. Pay your deposit\n2. Send your flight' },
  { what: 'Bold', typed: 'Check-in is **2 PM Friday**' },
  { what: 'Italic', typed: '*Optional:* the boat trip' },
  { what: 'Link', typed: 'The menu is [on their site](https://example.com)' },
  { what: 'New paragraph', typed: 'Leave an empty line.\n\nLike this.' },
]

/**
 * The one line under a box that takes formatting, saying how, and "See examples", which unfolds every kind beside
 * how guests see it. Nothing else is formatting, so outside guides (headings, pictures) would mislead.
 */
export function FormattingHint() {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="flex flex-col gap-2 text-[13px] font-normal text-muted">
      <span>
        Start a line with - for a bullet or 1. for a numbered list. **bold**, *italic*, [link
        text](https://…).{' '}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={(e) => {
            e.preventDefault()
            setOpen(!open)
          }}
          className="inline-flex min-h-[44px] items-center font-semibold text-royal underline underline-offset-2"
        >
          {open ? 'Hide examples' : 'See examples'}
        </button>
      </span>
      {open && (
        <span id={id} className="flex flex-col gap-3 rounded-xl bg-royal-pale px-4 py-3 text-ink">
          {EXAMPLES.map((ex) => (
            <span key={ex.what} className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <span className="font-semibold sm:col-span-2">{ex.what}</span>
              <span className="flex flex-col">
                <span className="text-muted">You type</span>
                <code className="whitespace-pre-wrap break-words font-mono text-[13px]">
                  {ex.typed}
                </code>
              </span>
              <span className="flex flex-col">
                <span className="text-muted">Guests see</span>
                <RichText text={ex.typed} className="text-[15px] text-body" />
              </span>
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
