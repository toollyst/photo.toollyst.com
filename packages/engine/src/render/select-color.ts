/*
 * The magic wand: pixels like the one picked. Plain arithmetic on RGBA
 * bytes, so the worker runs it on a canvas's pixels and tests run it on
 * arrays.
 */

/** What a color is selected by. */
export type ColorPick = {
  /** The pixel picked; past the picture's edges once a crop cut it off. */
  x: number;
  y: number;
  /** How far each channel (0–255), alpha too, may be from it. */
  tolerance: number;
  /** Only pixels joined to it side by side. */
  contiguous: boolean;
  /** The color it was (#rrggbb, #rrggbbaa): what it goes by off the picture. */
  color?: string;
};

const onto = (at: number, size: number) =>
  Math.min(size - 1, Math.max(0, Math.floor(at)));

/** The color of a pixel as a shape keeps it: #rrggbb, with its alpha where it isn't solid. */
export function colorAt(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): string {
  const at = (onto(y, height) * width + onto(x, width)) * 4;
  const bytes = [...data.subarray(at, at + (data[at + 3] === 255 ? 3 : 4))];
  return `#${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/** The channels of a color a shape keeps. */
const channelsOf = (color: string): number[] =>
  [1, 3, 5, 7].map((at) =>
    at < color.length ? Number.parseInt(color.slice(at, at + 2), 16) : 255,
  );

/**
 * The pixels whose every channel, alpha too, is within `tolerance` of the
 * one picked: a byte a pixel, 255 where chosen. Contiguous: only those
 * joined to it side by side. Picked off the picture, its color is the one
 * kept, joined to where that touches the side (or both) it is past; without
 * one kept, it is the nearest pixel on the picture. `out` is written over
 * when given (a picture's bytes, asked again and again).
 */
export function colorMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  { x, y, tolerance, contiguous, color }: ColorPick,
  out: Uint8Array<ArrayBuffer> = new Uint8Array(width * height),
): Uint8Array<ArrayBuffer> {
  out.fill(0);
  if (!width || !height) return out;
  const px = onto(x, width);
  const py = onto(y, height);
  const off = x < 0 || y < 0 || x > width || y > height;
  const at = (py * width + px) * 4;
  // For each channel, the values near enough: a pixel is four looks, no arithmetic.
  const near = [
    ...(off && color ? channelsOf(color) : data.subarray(at, at + 4)),
  ].map((value) =>
    Uint8Array.from({ length: 256 }, (_, i) =>
      Math.abs(i - value) <= tolerance ? 255 : 0,
    ),
  );
  if (!contiguous) {
    for (let p = 0, i = 0; p < out.length; p++, i += 4) {
      out[p] =
        near[0][data[i]] &
        near[1][data[i + 1]] &
        near[2][data[i + 2]] &
        near[3][data[i + 3]];
    }
    return out;
  }
  const flood = new Flood(data, width, height, near, out);
  if (off && color) {
    if (x < 0) flood.column(0);
    if (x > width) flood.column(width - 1);
    if (y < 0) flood.row(0);
    if (y > height) flood.row(height - 1);
  } else flood.from(py, px);
  return flood.run();
}

/**
 * Pixels joined to where it starts, found by runs: each row is read once,
 * when a run first comes beside it, into the runs of pixels alike in it;
 * joining goes from run to run, so what it costs is about one look at the
 * picture, however large what is found.
 */
class Flood {
  /** Of each row read: where each run starts and ends (the first past it), one after another. */
  private readonly runs: (Int32Array | undefined)[];
  /** Runs joined, and not looked round yet: a row, and the run's place in it. */
  private readonly waiting: number[] = [];
  private readonly read: Int32Array;

  constructor(
    private readonly data: Uint8ClampedArray,
    private readonly width: number,
    private readonly height: number,
    private readonly near: readonly Uint8Array[],
    private readonly out: Uint8Array<ArrayBuffer>,
  ) {
    this.runs = new Array(height);
    this.read = new Int32Array(width + 2);
  }

  from(row: number, column: number) {
    this.join(row, column, column + 1);
  }

  row(row: number) {
    this.join(row, 0, this.width);
  }

  column(column: number) {
    for (let row = 0; row < this.height; row++) this.from(row, column);
  }

  run(): Uint8Array<ArrayBuffer> {
    const { waiting, height } = this;
    while (waiting.length) {
      const at = waiting.pop() as number;
      const row = waiting.pop() as number;
      const runs = this.runsOf(row);
      const [start, end] = [-1 - runs[at], runs[at + 1]];
      if (row > 0) this.join(row - 1, start, end);
      if (row < height - 1) this.join(row + 1, start, end);
    }
    return this.out;
  }

  /** Joins a row's runs with a pixel from `start` to `end`, those not joined yet. */
  private join(row: number, start: number, end: number) {
    const { out, waiting } = this;
    const runs = this.runsOf(row);
    const from = row * this.width;
    // The first run that ends past `start`.
    let low = 0;
    let high = runs.length >> 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (runs[2 * middle + 1] > start) high = middle;
      else low = middle + 1;
    }
    for (let at = 2 * low; at < runs.length; at += 2) {
      const first = runs[at];
      // Joined ones are kept below zero.
      if ((first < 0 ? -1 - first : first) >= end) break;
      if (first < 0) continue;
      const last = from + runs[at + 1];
      // A few pixels are set sooner than a fill is called.
      if (last - from - first < 24) {
        for (let p = from + first; p < last; p++) out[p] = 255;
      } else out.fill(255, from + first, last);
      runs[at] = -1 - first;
      waiting.push(row, at);
    }
  }

  private runsOf(row: number): Int32Array {
    const known = this.runs[row];
    if (known) return known;
    const { data, width, read } = this;
    const [red, green, blue, alpha] = this.near;
    let count = 0;
    let inside = 0;
    for (let x = 0, i = row * width * 4; x < width; x++, i += 4) {
      const alike =
        red[data[i]] &
        green[data[i + 1]] &
        blue[data[i + 2]] &
        alpha[data[i + 3]];
      if (alike === inside) continue;
      inside = alike;
      read[count++] = x;
    }
    if (inside) read[count++] = width;
    const runs = read.slice(0, count);
    this.runs[row] = runs;
    return runs;
  }
}

/** `colorMask` as RGBA: black, opaque where chosen. */
export function selectColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  pick: ColorPick,
): Uint8ClampedArray<ArrayBuffer> {
  const chosen = colorMask(data, width, height, pick);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < chosen.length; p++) out[p * 4 + 3] = chosen[p];
  return out;
}
