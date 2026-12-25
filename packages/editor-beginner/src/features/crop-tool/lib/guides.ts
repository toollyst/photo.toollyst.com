/*
 * What a crop is composed by: lines over its frame, as paths in a box 1 × 1
 * that is stretched to it. Two of them lean one way, so they can be turned.
 */

export const GUIDES = [
  'none',
  'thirds',
  'grid',
  'diagonal',
  'triangle',
  'golden',
  'spiral',
] as const;

export type Guide = (typeof GUIDES)[number];

/** Which way one that leans is turned: mirrored across, down, or both. */
export const WAYS = 4;

const PHI = (1 + Math.sqrt(5)) / 2;
/** Parts of the grid each way: as many as there are while the photo is turned. */
const PARTS = 6;

const lines = (at: readonly number[]) =>
  at.map((n) => `M${n} 0V1M0 ${n}H1`).join('');

const parts = (count: number) =>
  lines(Array.from({ length: count - 1 }, (_, k) => (k + 1) / count));

/** From each corner at 45° on the photo: `across` is how wide the frame is for its height. */
function diagonals(across: number): string {
  // In a wide frame a line down from a corner is `1 / across` along by the bottom.
  const [x, y] = across >= 1 ? [1 / across, 1] : [1, across];
  return `M0 0L${x} ${y}M1 0L${1 - x} ${y}M0 1L${x} ${1 - y}M1 1L${1 - x} ${1 - y}`;
}

/** One corner to the other, and from the two left over square to that. */
function triangles(across: number): string {
  // The foot of the line from a corner to the diagonal, in the frame's own shape.
  const along = across ** 2 / (across ** 2 + 1);
  return `M0 1L1 0M0 0L${1 - along} ${along}M1 1L${along} ${1 - along}`;
}

/** Quarter circles in the squares a golden rectangle is made of, each on the last one's side. */
function spiral(): string {
  let d = 'M0 1';
  let [x, y, width, height] = [0, 0, PHI, 1];
  // Which side the square is taken from: left, top, right, bottom.
  for (let k = 0; k < 9; k++) {
    const side = Math.min(width, height);
    const ends = [
      [x + side, y],
      [x + width, y + side],
      [x + width - side, y + height],
      [x, y + height - side],
    ][k % 4];
    d += `A${side / PHI} ${side} 0 0 1 ${ends[0] / PHI} ${ends[1]}`;
    if (k % 4 === 0) x += side;
    if (k % 4 === 1) y += side;
    if (k % 2 === 0) width -= side;
    else height -= side;
  }
  return d;
}

const SPIRAL = spiral();

/** A guide's lines in a frame `across` times as wide as it is high. */
export function guidePath(guide: Guide, across: number): string {
  switch (guide) {
    case 'none':
      return '';
    case 'thirds':
      return parts(3);
    case 'grid':
      return parts(PARTS);
    case 'diagonal':
      return diagonals(across);
    case 'triangle':
      return triangles(across);
    case 'golden':
      return lines([1 - 1 / PHI, 1 / PHI]);
    case 'spiral':
      return SPIRAL;
  }
}

/** Whether a guide leans one way, so it is another once turned. */
export const leans = (guide: Guide) =>
  guide === 'triangle' || guide === 'spiral';

/** How a leaning guide is mirrored in the box 1 × 1, as an SVG transform. */
export function wayOf(guide: Guide, way: number): string | undefined {
  // Mirrored both ways, triangles are the same ones.
  const at = guide === 'triangle' ? way % 2 : way;
  if (!leans(guide) || !at) return undefined;
  const [x, y] = [at % 2 ? -1 : 1, at > 1 ? -1 : 1];
  return `translate(${x < 0 ? 1 : 0} ${y < 0 ? 1 : 0}) scale(${x} ${y})`;
}
