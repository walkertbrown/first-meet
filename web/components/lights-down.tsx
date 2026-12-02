// Look 2: on meet weekend the platform screens (5.24–5.28) and the corner page go Lights down,
// unless she picked Day. A page that should be dark renders this hidden mark; globals.css gives
// `:root:has(.lights-down)` the Lights down tokens unless the page's theme is Day
// (`data-theme="light"`, her choice on this device, or `?theme=light`). It is plain CSS: there is
// no light first paint, and leaving the page leaves the theme as it was.
export function LightsDown({ always = false }: { always?: boolean }) {
  return <i className={always ? 'lights-down lights-always' : 'lights-down'} hidden aria-hidden="true" />;
}
// `always` (plan 5.6, Dec 2): /live is Lights down whatever she picked on this device, Day included:
// globals.css gives `:root:has(.lights-always)` the Lights down tokens even under `data-theme="light"`.
