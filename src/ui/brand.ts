// The Badem mark: an almond ("badem") that is also a map pin, with Badem's paw inside: a cat who drops in
// on cities. Tile red with a paper-white paw (docs/DESIGN.md); the almond's seam is a darker line down
// its right side, drawn only where the mark is large enough to show it.

const PIN = "M32 61.5C24.8 51.5 13 39.5 13 25C13 12 21.2 2.8 32 2.8C42.8 2.8 51 12 51 25C51 39.5 39.2 51.5 32 61.5Z";
const SEAM = "M41 7.6C46.8 13.4 48.2 24.4 44.4 35.2C42.2 41.6 38 48.4 33.6 54.4";
const PAD = "M24.6 34.2C24.6 28.4 28.2 25.4 32 25.4C35.8 25.4 39.4 28.4 39.4 34.2C39.4 37.6 36.4 38.4 32 37.2C27.6 38.4 24.6 37.6 24.6 34.2Z";
const TOES = [[23.6, 22.6, -22], [28.6, 17.2, -8], [35.4, 17.2, 8], [40.4, 22.6, 22]] as const;

/** The mark as inline SVG (64 × 64 units); `seam` adds the almond's seam line (sizes from about 32 px). */
export function markSvg(opts: { seam?: boolean; className?: string; title?: string } = {}): string {
  const toes = TOES.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="2.9" ry="3.7" transform="rotate(${r} ${x} ${y})"/>`).join("");
  return `<svg class="${opts.className ?? "mark"}" viewBox="0 0 64 64" ${opts.title ? `role="img" aria-label="${opts.title}"` : 'aria-hidden="true"'}>`
    + `<path d="${PIN}" fill="var(--tile-red, #c2412d)"/>`
    + (opts.seam ? `<path d="${SEAM}" fill="none" stroke="var(--tile-red-hover, #a93623)" stroke-width="2.2" stroke-linecap="round"/>` : "")
    + `<g fill="var(--on-red, #fbf6ee)"><path d="${PAD}"/>${toes}</g></svg>`;
}

/**
 * The mark for the loading screen: an empty pin (a light tint of the red) that fills with red from the tip
 * up as the city loads; the paw stays white throughout. Set the fill with `fillLoaderMark(el, 0…1)`.
 */
export function loaderMarkSvg(): string {
  const toes = TOES.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="2.9" ry="3.7" transform="rotate(${r} ${x} ${y})"/>`).join("");
  return `<svg class="logo" viewBox="0 0 64 64" role="img" aria-label="Badem">`
    + `<defs><clipPath id="badem-fill"><rect class="fill-level" x="0" y="0" width="64" height="64"/></clipPath></defs>`
    + `<path d="${PIN}" fill="var(--tile-red-tint, #ecd6cb)"/>`
    + `<g clip-path="url(#badem-fill)"><path d="${PIN}" fill="var(--tile-red, #c2412d)"/>`
    + `<path d="${SEAM}" fill="none" stroke="var(--tile-red-hover, #a93623)" stroke-width="2.2" stroke-linecap="round"/></g>`
    + `<g fill="var(--on-red, #fbf6ee)"><path d="${PAD}"/>${toes}</g></svg>`;
}

/** How full the loading mark is (0 empty … 1 all red): the red rises from the tip of the pin. */
export function fillLoaderMark(svg: Element, f: number) {
  const level = svg.querySelector(".fill-level") as SVGRectElement | null;
  if (!level) return;
  const k = Math.max(0, Math.min(1, f));
  // the pin spans y 2.8 (top) … 61.5 (tip)
  level.style.transform = `translateY(${2.8 + (61.5 - 2.8) * (1 - k)}px)`;
}

/** Standalone SVG files (no CSS variables), for the favicon and the brand folder. */
export const MARK_PATHS = { PIN, SEAM, PAD, TOES };
