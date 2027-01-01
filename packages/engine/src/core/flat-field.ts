/*
 * A photo of plain white paper taken with the same lens (Lightroom's
 * Flat-Field Correction): how much darker, and of which color, the lens and
 * the sensor made each place of it. Kept as a few numbers, a smooth surface
 * of stops for each channel (a uniform cubic B-spline's control points), so
 * a photo needs the paper's photo only once. Pure.
 */

import { rollOff, unroll } from './color/raw-develop';

/** What makes a photo even again: the stops each place is brought up by. */
export type FlatField = {
  /** The photo it was measured on, by name. */
  name: string;
  /** Spans of the surface across and down; 3 more control points each way. */
  across: number;
  down: number;
  /**
   * Red, green and blue at each control point, row by row, in thousandths of
   * a stop: 0 where the paper was brightest.
   */
  stops: number[];
  /** How the photo it is for lies: its file's EXIF orientation, 1–8. */
  lies: number;
};

/** Spans along the long and the short side: a lens's corners in half a percent. */
const LONG = 12;
const SHORT = 8;
/** As many at most, in a field that is given. */
const MOST_SPANS = 24;
/** No more than this is ever brought up or down, in stops. */
const MOST_STOPS = 6;
/** Tiles along the long side: what is in each is one number. */
const TILES = 72;

const isWhole = (value: unknown, least: number, most: number) =>
  Number.isInteger(value) &&
  (value as number) >= least &&
  (value as number) <= most;

/** A field as kept, or null when the value isn't one. */
export function normalizeFlatField(value: unknown): FlatField | null {
  if (!value || typeof value !== 'object') return null;
  const { name, across, down, stops, lies } = value as Record<string, unknown>;
  if (!isWhole(across, 1, MOST_SPANS) || !isWhole(down, 1, MOST_SPANS)) {
    return null;
  }
  const count = ((across as number) + 3) * ((down as number) + 3) * 3;
  if (!Array.isArray(stops) || stops.length !== count) return null;
  if (!stops.every((each) => Number.isFinite(each))) return null;
  return {
    name: typeof name === 'string' ? name.slice(0, 200) : '',
    across: across as number,
    down: down as number,
    stops: stops.map((each: number) =>
      Math.max(
        -MOST_STOPS * 1000,
        Math.min(MOST_STOPS * 1000, Math.round(each)),
      ),
    ),
    lies: isWhole(lies, 1, 8) ? (lies as number) : 1,
  };
}

/** The four weights of a cubic B-spline at `t`, 0–1 between its middle two. */
const weights = (t: number): [number, number, number, number] => {
  const u = 1 - t;
  return [
    (u * u * u) / 6,
    (3 * t * t * t - 6 * t * t + 4) / 6,
    (3 * u * u * u - 6 * u * u + 4) / 6,
    (t * t * t) / 6,
  ];
};

/** Which span a place (0–1) is in, and where in it. */
const spanOf = (at: number, spans: number): [number, number] => {
  const x = Math.max(0, Math.min(1, at)) * spans;
  const span = Math.min(spans - 1, Math.floor(x));
  return [span, x - span];
};

/** The stops a place (0–1) of the photo is brought up by, in each channel. */
export function flatStopsAt(
  { across, down, stops }: Pick<FlatField, 'across' | 'down' | 'stops'>,
  x: number,
  y: number,
): [number, number, number] {
  const [col, tx] = spanOf(x, across);
  const [row, ty] = spanOf(y, down);
  const [wx, wy] = [weights(tx), weights(ty)];
  const sum: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const at = ((row + j) * (across + 3) + col + i) * 3;
      const w = (wx[i] * wy[j]) / 1000;
      for (let c = 0; c < 3; c++) sum[c] += w * stops[at + c];
    }
  }
  return sum;
}

/** Each channel's share of what is light, and not color. */
const LIGHT = [0.2126, 0.7152, 0.0722] as const;

/**
 * The stops used for how much of the light's and of the color's unevenness
 * is undone (1 is all of it): the field's own control points, ready to draw.
 */
export function flatTable(
  { stops }: Pick<FlatField, 'stops'>,
  light: number,
  color: number,
): Float32Array {
  const out = new Float32Array(stops.length);
  for (let i = 0; i < stops.length; i += 3) {
    const even =
      LIGHT[0] * stops[i] + LIGHT[1] * stops[i + 1] + LIGHT[2] * stops[i + 2];
    for (let c = 0; c < 3; c++) {
      out[i + c] = (even * light + (stops[i + c] - even) * color) / 1000;
    }
  }
  return out;
}

/**
 * Evens linear planes (RGBA, each pixel's light times its alpha) in place.
 * `knee`: where a RAW's highlights were rolled off from, evened as they were
 * before and rolled off again; 0 when they weren't.
 */
export function flatten(
  planes: Float32Array,
  width: number,
  height: number,
  field: FlatField,
  light: number,
  color: number,
  knee = 0,
) {
  const stops = Array.from(
    flatTable(field, light, color),
    (each) => each * 1000,
  );
  const surface = { across: field.across, down: field.down, stops };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const up = flatStopsAt(surface, (x + 0.5) / width, (y + 0.5) / height);
      const at = (y * width + x) * 4;
      const alpha = planes[at + 3] || 1;
      const was = knee ? rolledBy(planes, at, alpha, knee, unroll) : 1;
      for (let c = 0; c < 3; c++) planes[at + c] *= was * 2 ** up[c];
      const is = knee ? rolledBy(planes, at, alpha, knee, rollOff) : 1;
      for (let c = 0; c < 3; c++) planes[at + c] *= is;
    }
  }
}

/** What a pixel's channels are multiplied by as its brightest one is rolled off or back. */
function rolledBy(
  planes: Float32Array,
  at: number,
  alpha: number,
  knee: number,
  by: (value: number, knee: number) => number,
): number {
  const top = Math.max(planes[at], planes[at + 1], planes[at + 2]) / alpha;
  return top > knee ? by(top, knee) / top : 1;
}

/** Why a photo can't be what others are evened by. */
export type FlatProblem =
  /** Part of it is as white as it gets: how bright it was there isn't known. */
  | 'too-bright'
  | 'too-dark'
  /** There is something in it. */
  | 'not-plain';

export type FlatPicture = {
  width: number;
  height: number;
  /** RGBA, a byte each, sRGB encoded. */
  data: Uint8ClampedArray | Uint8Array;
};

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** How much of it may be as white as it gets: a lamp's glint, hot pixels. */
const WHITE_SHARE = 0.005;
const DARK = 0.004;
/** What a dust spot or a crease may be off the surface, in stops, before it isn't counted. */
const OFF = 0.06;
/** How many tiles may be off it in a plain photo. */
const OFF_SHARE = 0.12;

/** The mean of the middle half of some values: a speck or a hot pixel is not in it. */
function middle(values: number[]): number {
  values.sort((a, b) => a - b);
  const from = Math.floor(values.length / 4);
  const to = Math.max(from + 1, values.length - from);
  let sum = 0;
  for (let i = from; i < to; i++) sum += values[i];
  return sum / (to - from);
}

/** Solves `a`·x = `b` for three right sides at once, `a` symmetric and positive (Cholesky), in place. */
function solve(a: Float64Array, b: Float64Array, n: number) {
  for (let j = 0; j < n; j++) {
    for (let i = j; i < n; i++) {
      let sum = a[i * n + j];
      for (let k = 0; k < j; k++) sum -= a[i * n + k] * a[j * n + k];
      a[i * n + j] = i === j ? Math.sqrt(sum) : sum / a[j * n + j];
    }
  }
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) {
      let sum = b[i * 3 + c];
      for (let k = 0; k < i; k++) sum -= a[i * n + k] * b[k * 3 + c];
      b[i * 3 + c] = sum / a[i * n + i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i * 3 + c];
      for (let k = i + 1; k < n; k++) sum -= a[k * n + i] * b[k * 3 + c];
      b[i * 3 + c] = sum / a[i * n + i];
    }
  }
}

/**
 * A photo of white paper measured: a surface through the light of its tiles,
 * those a speck of dust or a crease is on left out. `white` is the value
 * (0–1, encoded) a pixel the sensor had too much light on has.
 */
export function measureFlatField(
  { width, height, data }: FlatPicture,
  name: string,
  lies = 1,
  white = 1,
): FlatField | FlatProblem {
  const wide = width >= height;
  const [across, down] = wide ? [LONG, SHORT] : [SHORT, LONG];
  const scale = TILES / Math.max(width, height);
  const cols = Math.min(width, Math.max(across * 2, Math.round(width * scale)));
  const rows = Math.min(height, Math.max(down * 2, Math.round(height * scale)));
  const top = white * 255 - 1.5;
  const tiles = new Float64Array(cols * rows * 3);
  let whites = 0;
  for (let row = 0; row < rows; row++) {
    const [y0, y1] = [row, row + 1].map((r) => Math.round((r * height) / rows));
    for (let col = 0; col < cols; col++) {
      const [x0, x1] = [col, col + 1].map((c) =>
        Math.round((c * width) / cols),
      );
      const values: [number[], number[], number[]] = [[], [], []];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const at = (y * width + x) * 4;
          if (Math.max(data[at], data[at + 1], data[at + 2]) >= top) whites++;
          for (let c = 0; c < 3; c++) values[c].push(LINEAR[data[at + c]]);
        }
      }
      for (let c = 0; c < 3; c++) {
        tiles[(row * cols + col) * 3 + c] = middle(values[c]);
      }
    }
  }
  if (whites > WHITE_SHARE * width * height) return 'too-bright';
  const dark = Array.from(tiles).filter((each) => each < DARK).length;
  if (dark > tiles.length / 50) return 'too-dark';
  const levels = tiles.map((each) => Math.log2(Math.max(each, DARK / 4)));

  const n = (across + 3) * (down + 3);
  const counted = new Float64Array(cols * rows).fill(1);
  let found = new Float64Array(n * 3);
  let off = 0;
  for (let pass = 0; pass < 6; pass++) {
    const a = new Float64Array(n * n);
    const b = new Float64Array(n * 3);
    for (let tile = 0; tile < cols * rows; tile++) {
      const w = counted[tile];
      if (!w) continue;
      const [col, row] = [tile % cols, Math.floor(tile / cols)];
      const [sx, tx] = spanOf((col + 0.5) / cols, across);
      const [sy, ty] = spanOf((row + 0.5) / rows, down);
      const [wx, wy] = [weights(tx), weights(ty)];
      for (let p = 0; p < 16; p++) {
        const i = (sy + (p >> 2)) * (across + 3) + sx + (p & 3);
        const wi = w * wx[p & 3] * wy[p >> 2];
        for (let c = 0; c < 3; c++) b[i * 3 + c] += wi * levels[tile * 3 + c];
        for (let q = 0; q < 16; q++) {
          const j = (sy + (q >> 2)) * (across + 3) + sx + (q & 3);
          a[i * n + j] += wi * wx[q & 3] * wy[q >> 2];
        }
      }
    }
    bendLittle(a, across + 3, down + 3);
    solve(a, b, n);
    found = b;
    // What is off the surface counts less the farther it is, then not at all.
    off = 0;
    const surface = {
      across,
      down,
      stops: Array.from(found, (each) => each * 1000),
    };
    for (let tile = 0; tile < cols * rows; tile++) {
      const at = flatStopsAt(
        surface,
        ((tile % cols) + 0.5) / cols,
        (Math.floor(tile / cols) + 0.5) / rows,
      );
      let far = 0;
      for (let c = 0; c < 3; c++) {
        far = Math.max(far, Math.abs(levels[tile * 3 + c] - at[c]));
      }
      const t = Math.min(1, far / OFF);
      counted[tile] = (1 - t * t) ** 2 || 0;
      if (t === 1) off++;
      // The first surface is pulled by what is on the paper: it only leans.
      if (pass === 0) counted[tile] = Math.min(1, OFF / Math.max(far, 1e-6));
    }
  }
  if (off > OFF_SHARE * cols * rows) return 'not-plain';
  return fromBrightest(
    { name, across, down, stops: Array.from(found), lies },
    cols,
    rows,
  );
}

/** Asks neighboring control points to lie along a line, just enough to hold those nothing was measured by. */
function bendLittle(a: Float64Array, cols: number, rows: number) {
  const LITTLE = 2e-3;
  const n = cols * rows;
  const straight = (i: number, j: number, k: number) => {
    const at = [i, j, k];
    const by = [1, -2, 1];
    for (let p = 0; p < 3; p++) {
      for (let q = 0; q < 3; q++) {
        a[at[p] * n + at[q]] += LITTLE * by[p] * by[q];
      }
    }
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (x + 2 < cols) straight(i, i + 1, i + 2);
      if (y + 2 < rows) straight(i, i + cols, i + 2 * cols);
      a[i * n + i] += 1e-9;
    }
  }
}

/** Levels of light (log 2) as the stops that bring each place up to the brightest. */
function fromBrightest(
  levels: FlatField,
  cols: number,
  rows: number,
): FlatField {
  let most: [number, number, number] = [0, 0, 0];
  let light = Number.NEGATIVE_INFINITY;
  const surface = { ...levels, stops: levels.stops.map((each) => each * 1000) };
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const at = flatStopsAt(surface, (col + 0.5) / cols, (row + 0.5) / rows);
      const sum = LIGHT[0] * at[0] + LIGHT[1] * at[1] + LIGHT[2] * at[2];
      if (sum > light) [light, most] = [sum, at];
    }
  }
  return {
    ...levels,
    stops: levels.stops.map((each, i) =>
      Math.round((most[i % 3] - each) * 1000),
    ),
  };
}

/** Where a place of the sensor is in the picture once it is upright, by EXIF's orientation. */
const UPRIGHT: Record<number, (x: number, y: number) => [number, number]> = {
  1: (x, y) => [x, y],
  2: (x, y) => [1 - x, y],
  3: (x, y) => [1 - x, 1 - y],
  4: (x, y) => [x, 1 - y],
  5: (x, y) => [y, x],
  6: (x, y) => [1 - y, x],
  7: (x, y) => [1 - y, 1 - x],
  8: (x, y) => [y, 1 - x],
};
/** Which orientation takes an upright place back to the sensor. */
const BACK: Record<number, number> = { 6: 8, 8: 6 };

/** The field as it is on a photo that lies another way (the camera held upright): the sensor's corners stay its corners. */
export function turnedField(field: FlatField, lies: number): FlatField {
  if (lies === field.lies || !UPRIGHT[lies]) return field;
  const aside = lies > 4 !== field.lies > 4;
  const [across, down] = aside
    ? [field.down, field.across]
    : [field.across, field.down];
  const [cols, rows] = [across + 3, down + 3];
  const [wasCols, wasRows] = [field.across + 3, field.down + 3];
  const stops: number[] = new Array(field.stops.length);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const sensor = UPRIGHT[BACK[lies] ?? lies](
        col / (cols - 1),
        row / (rows - 1),
      );
      const [x, y] = UPRIGHT[field.lies](...sensor);
      const from =
        (Math.round(y * (wasRows - 1)) * wasCols +
          Math.round(x * (wasCols - 1))) *
        3;
      for (let c = 0; c < 3; c++) {
        stops[(row * cols + col) * 3 + c] = field.stops[from + c];
      }
    }
  }
  return { ...field, across, down, stops, lies };
}
