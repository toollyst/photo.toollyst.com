/** The space between cards, both ways (the design's 20 px). */
export const GAP = 20;

/** How many columns fit: the design's four, fewer on narrow screens. */
export function lanesFor(width: number): number {
  if (width >= 880) return 4;
  if (width >= 560) return 3;
  return 2;
}

/** A column's width when `lanes` columns share `width` with gaps between. */
export const columnWidth = (width: number, lanes: number, gap = GAP) =>
  Math.max(0, (width - gap * (lanes - 1)) / lanes);

/** The shortest and tallest a card may be, over its width. */
const SHORTEST = 0.5;
const TALLEST = 2;

/**
 * A card's height in a column: its picture's shape kept, within reason, so
 * a panorama or a long strip still reads as a card.
 */
export function cardHeight(column: number, aspect: number): number {
  const ratio = aspect > 0 && Number.isFinite(aspect) ? 1 / aspect : 1;
  return Math.round(column * Math.min(TALLEST, Math.max(SHORTEST, ratio)));
}
