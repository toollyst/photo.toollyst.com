/*
 * Where photos looked at together go: each keeps its own shape, in rows
 * where all are as high, as many rows as make them the largest. There is
 * no grid of cells: a wide photo's place is wider than a tall one's.
 */

export type Box = { left: number; top: number; width: number; height: number };

/** How many rows photos this high take, each full before the next one; none when one alone is too wide. */
function rowsOf(
  aspects: readonly number[],
  height: number,
  width: number,
  gap: number,
): number[][] {
  const rows: number[][] = [];
  let across = Infinity;
  aspects.forEach((aspect, i) => {
    const wide = aspect * height;
    if (across + gap + wide > width + 1e-6) {
      rows.push([i]);
      across = wide;
    } else {
      rows[rows.length - 1].push(i);
      across += gap + wide;
    }
  });
  return rows;
}

/**
 * The places of photos of these shapes (width over height) in `width` ×
 * `height`, `gap` apart, in their order. A place is where a photo may be
 * seen: all the room there is, shared along a row by how wide each is.
 */
export function lookPlaces(
  aspects: readonly number[],
  { width, height }: { width: number; height: number },
  gap: number,
): Box[] {
  if (!aspects.length || width <= 0 || height <= 0) return [];
  const widest = Math.max(...aspects);
  /** Whether photos this high all fit. */
  const fits = (high: number) => {
    if (widest * high > width) return false;
    const rows = rowsOf(aspects, high, width, gap).length;
    return rows * high + (rows - 1) * gap <= height;
  };
  let least = 0;
  let most = height;
  if (fits(most)) least = most;
  // Halved until it is told to a hundredth of a pixel.
  while (most - least > 0.01) {
    const middle = (least + most) / 2;
    if (fits(middle)) least = middle;
    else most = middle;
  }
  // One wider than the room at any such height: a row of its own, as wide as it goes.
  const rows = least > 0 ? rowsOf(aspects, least, width, gap) : [];
  const high = (height - gap * (rows.length - 1)) / rows.length;
  return rows.flatMap((row, r) => {
    const across = width - gap * (row.length - 1);
    const sum = row.reduce((total, i) => total + aspects[i], 0);
    let left = 0;
    return row.map((i) => {
      const wide = (aspects[i] / sum) * across;
      const box = { left, top: r * (high + gap), width: wide, height: high };
      left += wide + gap;
      return box;
    });
  });
}
