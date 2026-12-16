import type { TermsDocument, TermsSection } from '@cc/types'

/**
 * One of Travel HQ's Terms documents: its title and numbered sections, as the /terms page and Terms screen show them.
 * The Organizer Terms end with the trip agreement guests sign (an "Addendum:" section, then one "Agreement: …" section
 * per part of it); that is a contract between guest and organizer, so it shows as its own part under a divider. It
 * stays inside the Organizer Terms' wording, so a change to the agreement still asks organizers to accept again.
 */
export function TermsText({ doc, level = 2 }: { doc: TermsDocument; level?: 2 | 3 }) {
  const Title = level === 2 ? 'h2' : 'h3'
  const Heading = level === 2 ? 'h3' : 'h4'
  const split = doc.sections.findIndex((s) => s.heading.startsWith('Addendum:'))
  const terms = split === -1 ? doc.sections : doc.sections.slice(0, split)
  const addendum = split === -1 ? null : doc.sections[split]
  const agreement = split === -1 ? [] : doc.sections.slice(split + 1)
  return (
    <section className="flex flex-col gap-3">
      <Title className="text-xl font-extrabold text-ink">{doc.title}</Title>
      {terms.map((s) => (
        <div key={s.heading} className="flex flex-col gap-1">
          <Heading className="font-bold text-ink">{s.heading}</Heading>
          <p className="whitespace-pre-line text-body">{s.body}</p>
        </div>
      ))}
      {addendum && (
        <div id="agreement" className="mt-4 flex flex-col gap-3 border-t border-rule pt-6">
          <Title className="text-xl font-extrabold text-ink">
            {addendum.heading.replace(/^Addendum:\s*/, '').replace(/^./, (c) => c.toUpperCase())}
          </Title>
          <p className="rounded-xl bg-royal-pale px-4 py-3 text-body">{addendum.body}</p>
          {agreement.map((s) => (
            <div key={s.heading} className="flex flex-col gap-2">
              <Heading className="font-bold text-ink">
                {s.heading.replace(/^Agreement:\s*/, '').replace(/^./, (c) => c.toUpperCase())}
              </Heading>
              <SectionBody section={s} />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/**
 * An agreement section: its own words as paragraphs, and each note about them (what changes with a trip's settings,
 * or when someone signs for a traveler) in a note panel, with the wording each version reads under its setting's name.
 */
function SectionBody({ section }: { section: TermsSection }) {
  if (!section.parts) return <p className="whitespace-pre-line text-body">{section.body}</p>
  return (
    <>
      {section.parts.map((p, i) =>
        p.kind === 'text' ? (
          <p key={i} className="text-body">
            {p.text}
          </p>
        ) : (
          <div key={i} className="flex flex-col gap-2 rounded-xl bg-royal-pale px-4 py-3">
            <p className="text-sm font-semibold text-royal">{p.text}</p>
            {p.versions.map((v) => (
              <div key={v.label ?? v.text} className="flex flex-col gap-0.5">
                {v.label && <p className="text-sm font-bold text-ink">{v.label}</p>}
                <p className="text-body">{v.text}</p>
              </div>
            ))}
          </div>
        )
      )}
    </>
  )
}
