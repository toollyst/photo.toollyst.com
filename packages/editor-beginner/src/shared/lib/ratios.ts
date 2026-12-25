/*
 * The shapes a photo is cropped to: a sheet of paper, or two numbers of
 * one's own. A ratio is as it is seen, across then down.
 */

export type Ratio = { width: number; height: number };

export type Paper = Ratio & { id: string; name: string };

/** Sheets a photo is most often printed on, upright. */
export const PAPERS: readonly Paper[] = [
  { id: 'a4', name: 'A4', width: 210, height: 297 },
  { id: '4x6', name: '4×6', width: 4, height: 6 },
  { id: '5x7', name: '5×7', width: 5, height: 7 },
  { id: '8x10', name: '8×10', width: 8, height: 10 },
];

export const swapped = ({ width, height }: Ratio): Ratio => ({
  width: height,
  height: width,
});

/** As the crop layers keep it. */
export const ratioText = ({ width, height }: Ratio) => `${width}:${height}`;

/** The two numbers of a crop layer's ratio; null when it has none (`free`). */
export function ratioFrom(text: string): Ratio | null {
  const [width, height = 1] = text.split(':').map(Number);
  return width > 0 && height > 0 ? { width, height } : null;
}

const sameShape = (a: Ratio, b: Ratio) =>
  Math.abs(a.width * b.height - a.height * b.width) <
  1e-3 * a.height * b.height;

/** The paper of a ratio, whichever way it lies. */
export const paperOf = (ratio: Ratio): Paper | undefined =>
  PAPERS.find(
    (paper) => sameShape(paper, ratio) || sameShape(swapped(paper), ratio),
  );

/** A paper the way something `like` it lies: across when that is wider than tall. */
export const paperLike = (
  { width, height }: Ratio,
  like: Ratio | null,
): Ratio =>
  like && like.width > like.height
    ? { width: height, height: width }
    : { width, height };
