import type { Strip } from './strip';

/*
 * The letters of a line apart from what is behind them: how much of each
 * pixel is ink, and its color. Pure.
 */

export type Ink = {
  /** How much of each pixel is ink, 0–255. */
  cover: Uint8ClampedArray;
  width: number;
  height: number;
  color: [number, number, number];
  /** What is behind each pixel, RGB, as smooth as it is round the letters. */
  ground: Float32Array;
};

type RGB = [number, number, number];

const far = (a: ArrayLike<number>, at: number, [r, g, b]: RGB) => {
  const [dr, dg, db] = [a[at] - r, a[at + 1] - g, a[at + 2] - b];
  return dr * dr + dg * dg + db * db;
};

/** The colors a strip is made of, at most `most`, each the mean of what is nearest it, and how much of the line and of its rim each is. */
function colorsOf(
  { data, width, height }: Strip,
  rim: number,
  most: number,
): { color: RGB; within: number; round: number }[] {
  const every = Math.max(1, Math.floor((width * height) / 20_000));
  const picked: number[] = [];
  for (let i = 0; i < width * height; i += every) picked.push(i);
  // The first ones as far from each other as they come.
  const colors: RGB[] = [[data[0], data[1], data[2]]];
  const nearest = picked.map((i) => far(data, i * 4, colors[0]));
  while (colors.length < most) {
    let next = 0;
    for (let k = 1; k < picked.length; k++)
      if (nearest[k] > nearest[next]) next = k;
    if (nearest[next] < 400) break;
    const at = picked[next] * 4;
    const color: RGB = [data[at], data[at + 1], data[at + 2]];
    colors.push(color);
    for (let k = 0; k < picked.length; k++)
      nearest[k] = Math.min(nearest[k], far(data, picked[k] * 4, color));
  }
  const isRim = (i: number) => {
    const x = i % width;
    const y = (i - x) / width;
    return y < rim || y >= height - rim || x < rim || x >= width - rim;
  };
  let told = colors.map((color) => ({ color, within: 0, round: 0 }));
  for (let turn = 0; turn < 8; turn++) {
    const sums = told.map(() => [0, 0, 0, 0, 0]);
    for (const i of picked) {
      let best = 0;
      for (let c = 1; c < told.length; c++)
        if (
          far(data, i * 4, told[c].color) < far(data, i * 4, told[best].color)
        )
          best = c;
      const sum = sums[best];
      sum[0] += data[i * 4];
      sum[1] += data[i * 4 + 1];
      sum[2] += data[i * 4 + 2];
      sum[3] += 1;
      if (isRim(i)) sum[4] += 1;
    }
    told = sums
      .filter(([, , , count]) => count)
      .map(([r, g, b, count, round]) => ({
        color: [r / count, g / count, b / count],
        within: count - round,
        round,
      }));
  }
  const round = told.reduce((sum, each) => sum + each.round, 0) || 1;
  const within = told.reduce((sum, each) => sum + each.within, 0) || 1;
  return told.map((each) => ({
    ...each,
    within: each.within / within,
    round: each.round / round,
  }));
}

/** What is behind is worked out on cells of this many pixels: it is smooth. */
const CELL = 4;

/** The weighted mean round each pixel, about `reach` pixels each way, of the strip's colors. */
function meanRound(
  data: Uint8ClampedArray,
  weights: Float32Array,
  width: number,
  height: number,
  reach: number,
): Float32Array {
  const w = Math.ceil(width / CELL);
  const h = Math.ceil(height / CELL);
  // Red, green, blue and the weight, each cell the sum of its pixels'.
  let from = new Float32Array(w * h * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const to = (Math.floor(y / CELL) * w + Math.floor(x / CELL)) * 4;
      const weight = weights[i];
      from[to] += data[i * 4] * weight;
      from[to + 1] += data[i * 4 + 1] * weight;
      from[to + 2] += data[i * 4 + 2] * weight;
      from[to + 3] += weight;
    }
  const wide = Math.max(1, Math.round(reach / CELL));
  const pass = (count: number, lines: number, step: number, next: number) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++)
      for (let c = 0; c < 4; c++) {
        const first = line * next * 4 + c;
        const on = step * 4;
        let sum = 0;
        for (let i = 0; i < Math.min(wide, count); i++)
          sum += from[first + i * on];
        for (let i = 0; i < count; i++) {
          if (i + wide < count) sum += from[first + (i + wide) * on];
          if (i > wide) sum -= from[first + (i - wide - 1) * on];
          to[first + i * on] = sum;
        }
      }
    from = to;
  };
  for (let turn = 0; turn < 2; turn++) {
    pass(w, h, 1, w);
    pass(h, w, w, 1);
  }
  for (let i = 0; i < w * h; i++) {
    const weight = from[i * 4 + 3] || 1;
    for (let c = 0; c < 3; c++) from[i * 4 + c] /= weight;
  }
  // Back on the pixels, between the cells' middles.
  const mean = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const at = Math.max(0, (y + 0.5) / CELL - 0.5);
    const top = Math.min(h - 1, Math.floor(at));
    const down = Math.min(h - 1, top + 1);
    const fy = at - top;
    for (let x = 0; x < width; x++) {
      const along = Math.max(0, (x + 0.5) / CELL - 0.5);
      const left = Math.min(w - 1, Math.floor(along));
      const right = Math.min(w - 1, left + 1);
      const fx = along - left;
      const to = (y * width + x) * 3;
      for (let c = 0; c < 3; c++) {
        const upper =
          from[(top * w + left) * 4 + c] * (1 - fx) +
          from[(top * w + right) * 4 + c] * fx;
        const lower =
          from[(down * w + left) * 4 + c] * (1 - fx) +
          from[(down * w + right) * 4 + c] * fx;
        mean[to + c] = upper * (1 - fy) + lower * fy;
      }
    }
  }
  return mean;
}

/** The letters of a line cut out with `rim` pixels of what is round it on every side; null when nothing in it stands apart. */
export function inkOf(strip: Strip, rim: number): Ink | null {
  const { data, width, height } = strip;
  const colors = colorsOf(strip, rim, 6);
  const behind = [...colors].sort((a, b) => b.round - a.round)[0];
  // Ink is in the line and not round it, and far from what is.
  const ink = colors
    .filter((each) => each !== behind && each.within > each.round)
    .map((each) => ({
      ...each,
      stands:
        (each.within - each.round) *
        Math.sqrt(far(each.color, 0, behind.color)),
    }))
    .sort((a, b) => b.stands - a.stands)[0];
  if (!ink) return null;
  const count = width * height;
  let color = ink.color;
  let ground: Float32Array = new Float32Array(0);
  const cover = new Uint8ClampedArray(count);
  const reach = Math.max(2, Math.round(height / 6));
  let weights = new Float32Array(count);
  const apart = far(color, 0, behind.color);
  for (let i = 0; i < count; i++)
    weights[i] = far(data, i * 4, color) > apart / 2 ? 1 : 0.0001;
  for (let turn = 0; turn < 3; turn++) {
    ground = meanRound(data, weights, width, height, reach);
    const full: number[] = [];
    const next = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let [along, long] = [0, 0];
      for (let c = 0; c < 3; c++) {
        const way = color[c] - ground[i * 3 + c];
        along += (data[i * 4 + c] - ground[i * 3 + c]) * way;
        long += way * way;
      }
      const share = long > 100 ? along / long : 0;
      // What is off the way from behind to ink is something else.
      let off = 0;
      for (let c = 0; c < 3; c++) {
        const way = color[c] - ground[i * 3 + c];
        off += (data[i * 4 + c] - ground[i * 3 + c] - share * way) ** 2;
      }
      cover[i] = off > long / 6 ? 0 : share * 255;
      next[i] = share < 0.15 ? 1 : 0.0001;
      if (share > 0.8) full.push(i);
    }
    weights = next;
    if (full.length > 10) {
      // The ink's own color, from where it covers the most.
      full.sort(
        (a, b) =>
          far(data, b * 4, behind.color) - far(data, a * 4, behind.color),
      );
      const most = full.slice(0, Math.max(10, Math.floor(full.length / 2)));
      color = [0, 1, 2].map(
        (c) => most.reduce((sum, i) => sum + data[i * 4 + c], 0) / most.length,
      ) as RGB;
    }
  }
  return {
    cover: lettersOnly(cover, width, height, rim),
    width,
    height,
    color,
    ground,
  };
}

/** What is surely ink. */
const INKED = 0.8;
/** What only leans its way is told from it at these, each for what was joined to the picture round the line at the one before. */
const LEANS = [0.3, 0.5, 0.7];

/** The ink without what else is of its color round it: a letter is dark to its middle, and in the line. */
function lettersOnly(
  cover: Uint8ClampedArray,
  width: number,
  height: number,
  rim: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(cover.length);
  const taken = new Uint8Array(cover.length);
  const waiting = new Int32Array(cover.length);
  for (const leans of LEANS) {
    const seen = Uint8Array.from(taken);
    for (let start = 0; start < cover.length; start++) {
      if (seen[start] || cover[start] < leans * 255) continue;
      let count = 1;
      let most = 0;
      let middle = 0;
      let edge = false;
      waiting[0] = start;
      seen[start] = 1;
      for (let next = 0; next < count; next++) {
        const at = waiting[next];
        const x = at % width;
        const y = (at - x) / width;
        most = Math.max(most, cover[at]);
        if (y >= rim && y < height - rim) middle += 1;
        if (!x || !y || x === width - 1 || y === height - 1) edge = true;
        for (const [nx, ny] of [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ]) {
          const to = ny * width + nx;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (seen[to] || cover[to] < leans * 255) continue;
          seen[to] = 1;
          waiting[count++] = to;
        }
      }
      if (most < INKED * 255 || edge || middle * 2 < count) continue;
      // With the soft edge round it, which leans less than that.
      for (let next = 0; next < count; next++) {
        const at = waiting[next];
        taken[at] = 1;
        for (const to of [at, at - 1, at + 1, at - width, at + width])
          if (to >= 0 && to < out.length) out[to] = cover[to];
      }
    }
  }
  return out;
}

/** Small ink runs this far past where it is seen, in pixels. */
const BLURRED = 2;
/** So much of a line's box is where its letters are darkest. */
const DARKEST = 0.01;

/** How much ink there is in small letters, which are nowhere all ink. */
export type Tone = {
  /** The color where they are darkest: they are no lighter than that. */
  darkest: [number, number, number];
  /** Of ink as dark as that, how many pixels full there are. */
  amount: number;
  /** The color of letters whose ink covers so many pixels in all. */
  covering(pixels: number): [number, number, number];
};

/** What small letters' pixels say together of their ink: null when they say nothing. */
export function toneOf(
  { data, width, height }: Strip,
  { cover, ground }: Ink,
  box: { left: number; top: number; right: number; bottom: number },
): Tone | null {
  const near = new Uint8Array(width * height);
  for (let y = box.top; y < box.bottom; y++)
    for (let x = box.left; x < box.right; x++) {
      if (cover[y * width + x] < 64) continue;
      const [top, left] = [Math.max(0, y - BLURRED), Math.max(0, x - BLURRED)];
      for (let j = top; j <= Math.min(height - 1, y + BLURRED); j++)
        for (let i = left; i <= Math.min(width - 1, x + BLURRED); i++)
          near[j * width + i] = 1;
    }
  const behind = [0, 0, 0];
  const more = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < near.length; i++) {
    if (!near[i]) continue;
    count += 1;
    for (let c = 0; c < 3; c++) {
      behind[c] += ground[i * 3 + c];
      more[c] += data[i * 4 + c] - ground[i * 3 + c];
    }
  }
  const long = Math.hypot(...more);
  if (!count || !long) return null;
  const way = more.map((each) => each / long);
  const along: number[] = [];
  for (let i = 0; i < near.length; i++) {
    if (!near[i]) continue;
    let far = 0;
    for (let c = 0; c < 3; c++)
      far += (data[i * 4 + c] - ground[i * 3 + c]) * way[c];
    along.push(far);
  }
  along.sort((a, b) => b - a);
  const area = (box.right - box.left) * (box.bottom - box.top);
  const some = along.slice(0, Math.max(6, Math.round(area * DARKEST)));
  const most = some.reduce((sum, each) => sum + each, 0) / some.length;
  if (most <= 0) return null;
  const at = (far: number) =>
    way.map((each, c) =>
      Math.min(255, Math.max(0, behind[c] / count + each * far)),
    ) as [number, number, number];
  return {
    darkest: at(most),
    amount: long / most,
    covering: (pixels) => at(Math.max(most, pixels ? long / pixels : 0)),
  };
}
