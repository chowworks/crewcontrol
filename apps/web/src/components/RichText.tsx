import { Fragment } from 'react'
import { parseRichText, type Inline } from '@cc/types'
import { openHelpAt } from './HelpButton'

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

/** The one line under a box that takes formatting, saying how, with a link to the full answer in Help. */
export function FormattingHint() {
  return (
    <span className="text-[13px] font-normal text-muted">
      Start a line with - for a bullet or 1. for a numbered list. **bold**, *italic*, [link
      text](https://…).{' '}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          openHelpAt('trip-text-formatting')
        }}
        className="inline-flex min-h-[44px] items-center font-semibold text-royal underline underline-offset-2"
      >
        Formatting help
      </button>
    </span>
  )
}
