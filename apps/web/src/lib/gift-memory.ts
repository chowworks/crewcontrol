// The gift link someone opened (issue #124), remembered per trip in this browser, so the trip page and the join page
// still know about it when they come back without the link. A convenience only: without storage, the link still works.
const key = (slug: string) => `cc:gift:${slug}`

export function rememberGift(slug: string, token: string) {
  try {
    localStorage.setItem(key(slug), token)
  } catch {
    // Storage refused: the link itself still carries the gift.
  }
}

export function recallGift(slug: string): string | null {
  try {
    return localStorage.getItem(key(slug))
  } catch {
    return null
  }
}

export function forgetGift(slug: string) {
  try {
    localStorage.removeItem(key(slug))
  } catch {
    // Nothing to forget.
  }
}
