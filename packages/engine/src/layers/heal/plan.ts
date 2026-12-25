import type { PixelBox } from '../../retouch/pixels';

/*
 * What the healing brush puts up on the GPU and reads off it at once
 * (`gpu.ts`), so a hundred spots don't wait for it a hundred times: the
 * brushes of many strokes side by side on a page, and what is round many
 * spots read together. The strokes are painted in their order all the
 * same. Pure.
 */

type Size = { width: number; height: number };

/** The strokes `from` up to `to`, their brushes side by side on a canvas of this size, each with its corner `at`. */
export type BrushPage = Size & {
  from: number;
  to: number;
  at: { x: number; y: number }[];
};

/** Bytes a pixel of a brush takes on the GPU. */
const BRUSH_BYTES = 16;

/** How much larger than the brushes on it a page may be. */
const ROOMY = 1.5;

/** The fewest strokes worth a page: one of two brushes took a Mac some ms more than the two alone. */
const WORTH = 4;

const pixelsOf = ({ width, height }: Size) => width * height;

/** `sizes` side by side in rows, the highest first, on a page about as wide as high. */
function laid(sizes: readonly Size[]): Size & Pick<BrushPage, 'at'> {
  const pixels = sizes.reduce((sum, size) => sum + pixelsOf(size), 0);
  const across = sizes.reduce(
    (most, { width }) => Math.max(most, width),
    Math.ceil(Math.sqrt(pixels)),
  );
  const at: { x: number; y: number }[] = new Array(sizes.length);
  let [x, y, row, width] = [0, 0, 0, 0];
  for (const { i, size } of sizes
    .map((size, i) => ({ i, size }))
    .sort((a, b) => b.size.height - a.size.height)) {
    if (x + size.width > across) {
      y += row;
      x = 0;
    }
    if (x === 0) row = size.height;
    at[i] = { x, y };
    x += size.width;
    width = Math.max(width, x);
  }
  return { width, height: y + row, at };
}

/**
 * Pages for brushes of `sizes`, in their order: as many on each as it
 * holds in `bytes` of the GPU, a page no more than half as large again as
 * the brushes on it (a long wire among dots goes alone, and so does one
 * past `bytes`). Few are each alone.
 */
export function brushPages(sizes: readonly Size[], bytes: number): BrushPage[] {
  const pages: BrushPage[] = [];
  const alone = (from: number): BrushPage => ({
    from,
    to: from + 1,
    ...laid(sizes.slice(from, from + 1)),
  });
  let from = 0;
  while (from < sizes.length) {
    // As many as would fill it with nothing left empty.
    let most = from + 1;
    let pixels = pixelsOf(sizes[from]);
    while (most < sizes.length) {
      pixels += pixelsOf(sizes[most]);
      if (pixels * BRUSH_BYTES > bytes) break;
      most++;
    }
    // Those, or by halves between a run that fits and one that doesn't:
    // tried one stroke more at a time, thousands of dots took seconds.
    let page = alone(from);
    let past = most + 1;
    let to = most;
    while (past - page.to > 1) {
      const on = sizes.slice(from, to);
      const next = laid(on);
      const size = pixelsOf(next);
      const brushes = on.reduce((sum, each) => sum + pixelsOf(each), 0);
      if (size * BRUSH_BYTES <= bytes && size <= ROOMY * brushes) {
        page = { from, to, ...next };
      } else {
        past = to;
      }
      to = (page.to + past) >> 1;
    }
    if (page.to - from >= WORTH) pages.push(page);
    else for (let i = from; i < page.to; i++) pages.push(alone(i));
    from = page.to;
  }
  return pages;
}

/** A stroke to paint in `box`, and what round it is read off the GPU to find where it copies from (null for one that asks for nothing ahead). */
export type Turn = { box: PixelBox; around: PixelBox | null };

const meet = (a: PixelBox, b: PixelBox) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/**
 * Which of `turns` read what is round them together at the turn of `first`
 * (which does): those after it as far as none reads where a stroke still
 * to be painted before it paints, and as `bytesOf` them keep in `bytes`.
 */
export function readTogether(
  turns: readonly Turn[],
  first: number,
  bytes: number,
  bytesOf: (around: PixelBox) => number,
): number[] {
  const together: number[] = [];
  let held = 0;
  for (let i = first; i < turns.length; i++) {
    const { around } = turns[i];
    if (!around) continue;
    held += bytesOf(around);
    if (i > first && held > bytes) break;
    let clear = true;
    for (let j = first; clear && j < i; j++)
      clear = !meet(around, turns[j].box);
    if (!clear) break;
    together.push(i);
  }
  return together;
}
