import { makeSlug } from './slug'

describe('makeSlug', () => {
  it('makes a readable link from the name, with a short random tail', () => {
    expect(makeSlug("  Simone's 41st in Tulum (copy)! ")).toMatch(
      /^simone-s-41st-in-tulum-copy-[0-9a-f]{4}$/
    )
    expect(makeSlug('Café Weekend')).toMatch(/^cafe-weekend-[0-9a-f]{4}$/)
  })

  it('falls back to "trip" for a name with no letters or numbers', () => {
    expect(makeSlug('--- !!! ---')).toMatch(/^trip-[0-9a-f]{4}$/)
  })
})
