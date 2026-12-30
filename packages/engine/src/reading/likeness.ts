/*
 * How alike two drawings of the same words are. Pure.
 */

export type Drawn = { cover: Uint8ClampedArray; width: number; height: number };

export type InkBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** The box the ink of a drawing is in; null when there is none. A speck makes no edge. */
export function inkBox({ cover, width, height }: Drawn): InkBox | null {
  const rows = new Float32Array(height);
  const columns = new Float32Array(width);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = cover[y * width + x];
      if (at < 64) continue;
      rows[y] += at / 255;
      columns[x] += at / 255;
    }
  const ends = (sums: Float32Array, least: number) => {
    let from = 0;
    while (from < sums.length && sums[from] < least) from++;
    let to = sums.length;
    while (to > from && sums[to - 1] < least) to--;
    return [from, to];
  };
  const [top, bottom] = ends(rows, 1);
  const [left, right] = ends(columns, 1);
  return bottom > top && right > left ? { left, top, right, bottom } : null;
}

/**
 * Where the ink ends in the box it is in, finer than a pixel: an edge the
 * ink covers half as well as what is next to it is half a pixel in.
 */
export function inkEdges({ cover, width }: Drawn, box: InkBox): InkBox {
  const { left, top, right, bottom } = box;
  /** The darkest pixel of a row, or a column. */
  const darkest = (at: number, down: boolean) => {
    let most = 0;
    for (let i = down ? left : top; i < (down ? right : bottom); i++)
      most = Math.max(
        most,
        down ? cover[at * width + i] : cover[i * width + at],
      );
    return most;
  };
  /** How much of the edge is not ink. */
  const out = (edge: number, next: number, down: boolean) =>
    1 - Math.min(1, darkest(edge, down) / (darkest(next, down) || 1));
  if (bottom - top < 3 || right - left < 3) return box;
  return {
    left: left + out(left, left + 1, false),
    top: top + out(top, top + 1, true),
    right: right - out(right - 1, right - 2, false),
    bottom: bottom - out(bottom - 1, bottom - 2, true),
  };
}

/** Which pixels each of `count` steps of `step` from `from` covers, and how much of each: `[first, shares]`. */
const covering = (from: number, step: number, count: number) =>
  Array.from({ length: count }, (_, i): [number, number[]] => {
    const start = from + i * step;
    const end = start + step;
    const first = Math.floor(start);
    const shares: number[] = [];
    for (let at = first; at < end; at++)
      shares.push((Math.min(end, at + 1) - Math.max(start, at)) / step);
    return [first, shares];
  });

/** A part of a drawing at another size, each pixel the mean of what it covers; nothing past its edges. */
export function fitted(
  { cover, width, height }: Drawn,
  box: InkBox,
  to: { width: number; height: number },
): Drawn {
  const down = covering(box.top, (box.bottom - box.top) / to.height, to.height);
  const over = covering(box.left, (box.right - box.left) / to.width, to.width);
  const [first] = over[0];
  const [lastFrom, lastShares] = over[over.length - 1];
  const left = Math.max(0, first);
  const right = Math.min(width, lastFrom + lastShares.length);
  const row = new Float32Array(width);
  const out = new Uint8ClampedArray(to.width * to.height);
  for (let y = 0; y < to.height; y++) {
    row.fill(0);
    const [top, shares] = down[y];
    for (let j = 0; j < shares.length; j++) {
      const from = top + j;
      if (from < 0 || from >= height) continue;
      const share = shares[j];
      for (let x = left; x < right; x++)
        row[x] += cover[from * width + x] * share;
    }
    for (let x = 0; x < to.width; x++) {
      const [at, parts] = over[x];
      let sum = 0;
      for (let i = 0; i < parts.length; i++)
        sum += (row[at + i] ?? 0) * parts[i];
      out[y * to.width + x] = sum;
    }
  }
  return { cover: out, ...to };
}

/**
 * 0 (nothing in common) to 1 (the same), of two drawings of one size,
 * wherever `b` lies best within a pixel of `a`. The ink of small letters is
 * nowhere whole, so how dark theirs is says little: `faint` takes `a` as
 * light as is most like `b`.
 */
export function likeness(a: Drawn, b: Drawn, faint = false): number {
  const { width, height } = a;
  let best = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      let [apart, both] = [0, 0];
      let light = 1;
      if (faint) {
        let [shared, own] = [0, 0];
        for (let y = Math.max(0, -dy); y < Math.min(height, height - dy); y++)
          for (let x = Math.max(0, -dx); x < Math.min(width, width - dx); x++) {
            const p = a.cover[y * width + x];
            shared += p * b.cover[(y + dy) * width + x + dx];
            own += p * p;
          }
        light = own ? Math.min(1, Math.max(0.4, shared / own)) : 1;
      }
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const p = a.cover[y * width + x] * light;
          const [qx, qy] = [x + dx, y + dy];
          const q =
            qx >= 0 && qy >= 0 && qx < width && qy < height
              ? b.cover[qy * width + qx]
              : 0;
          apart += Math.abs(p - q);
          both += p + q;
        }
      best = Math.max(best, both ? 1 - apart / both : 0);
    }
  return best;
}
