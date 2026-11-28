import Handlebars from 'handlebars'
import { parseRichText, type Inline } from '../trips/trip-types'

const esc = Handlebars.escapeExpression

function spans(list: Inline[]): string {
  return list
    .map((s) =>
      s.kind === 'text'
        ? esc(s.text)
        : s.kind === 'bold'
          ? `<strong>${spans(s.children)}</strong>`
          : s.kind === 'italic'
            ? `<em>${spans(s.children)}</em>`
            : `<a href="${esc(s.href)}" style="color:#5A2D91;font-weight:600;">${spans(s.children)}</a>`
    )
    .join('')
}

/**
 * An organizer's text (an announcement) as email HTML, with the same formatting the trip page shows: line breaks,
 * lists, bold, italic and web, email or phone links. Every piece of their text is escaped. No newlines between tags,
 * because the templates put it in a box that keeps white space as typed.
 */
export function richTextEmailHtml(text: string): string {
  return parseRichText(text)
    .map((b, n) => {
      const margin = n === 0 ? 'margin:0;' : b.tight ? 'margin:4px 0 0;' : 'margin:12px 0 0;'
      const items = (list: Inline[][]) => list.map((i) => `<li>${spans(i)}</li>`).join('')
      return b.kind === 'paragraph'
        ? `<p style="${margin}">${b.lines.map(spans).join('<br>')}</p>`
        : b.kind === 'bullets'
          ? `<ul style="${margin}padding-left:24px;">${items(b.items)}</ul>`
          : `<ol start="${b.start}" style="${margin}padding-left:24px;">${items(b.items)}</ol>`
    })
    .join('')
}
