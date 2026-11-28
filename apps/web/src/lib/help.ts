export const OPEN_HELP = 'travelhq:open-help'

/** Opens the page's Help at one answer, unfolded first (a link beside a box, such as "Formatting help"). */
export function openHelpAt(key: string) {
  window.dispatchEvent(new CustomEvent(OPEN_HELP, { detail: key }))
}
