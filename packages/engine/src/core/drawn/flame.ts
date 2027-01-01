import { seededRandom } from '../../render/random';
import { polylineOf, walkLine } from '../path/path-walk';
import type { PathData, PathXY } from '../path/vector-path';

/*
 * Fire drawn from a number: how hot each place is, by where it lies along a
 * flame and across it, both pulled about by noise that grows toward the
 * tip, and a color by how hot it is. Pure.
 */

export const FLAMES = ['along', 'rising', 'candle'] as const;
export type FlameKind = (typeof FLAMES)[number];

export type FlameOptions = {
  kind: FlameKind;
  /** Where it burns, in pixels of the picture. */
  path: PathData;
  /** How wide a flame is at its widest, and how tall one that rises from the line, in pixels. */
  width: number;
  length: number;
  /** How many rise from the line. */
  tongues: number;
  /** Which way they rise, degrees counterclockwise from the right. */
  direction: number;
  /** 0–100 each. */
  turbulence: number;
  detail: number;
  glow: number;
  seed: number;
};

/** One flame: its line from foot to tip, a point every so often, and how wide it is. */
type Spine = {
  xs: Float64Array;
  ys: Float64Array;
  width: number;
  length: number;
  seed: number;
  /** As hot as this at its foot. */
  heat: number;
};

/** Pieces a flame's line is looked at in. */
const PIECES = 20;

/** A smooth number 0–1 for a place, the same for the same place and seed. */
function noiseOf(seed: number) {
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash(i, j);
    const b = hash(i + 1, j);
    const c = hash(i, j + 1);
    const d = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x: number, y: number) =>
    (noise(x, y) * 4 +
      noise(x * 2.03 + 17, y * 2.03) * 2 +
      noise(x * 4.1, y * 4.1 + 31)) /
    7;
}

function spinesOf(options: FlameOptions): Spine[] {
  const { kind, path, width, length, tongues, direction, turbulence } = options;
  const random = seededRandom(Math.round(options.seed) || 1);
  const walks = path.flatMap((subpath) => {
    const line = polylineOf(subpath);
    return line ? [walkLine(line)] : [];
  });
  const made = (
    at: (t: number) => PathXY,
    long: number,
    wide: number,
    heat: number,
  ): Spine => {
    const xs = new Float64Array(PIECES + 1);
    const ys = new Float64Array(PIECES + 1);
    for (let i = 0; i <= PIECES; i++) {
      const { x, y } = at(i / PIECES);
      xs[i] = x;
      ys[i] = y;
    }
    const seed = Math.floor(random() * 1e9);
    return { xs, ys, width: wide, length: long, seed, heat };
  };
  if (kind !== 'rising') {
    return walks.map((walk) =>
      made((t) => walk.at(walk.length * t * 0.9999), walk.length, width, 1),
    );
  }
  const whole = walks.reduce((sum, walk) => sum + walk.length, 0) || 1;
  const turn = (direction * Math.PI) / 180;
  const wild = turbulence / 100;
  return walks.flatMap((walk) => {
    const count = Math.max(1, Math.round((tongues * walk.length) / whole));
    return Array.from({ length: count }, (_, i) => {
      const along = ((i + 0.5 + (random() - 0.5) * 0.9) / count) * walk.length;
      const foot = walk.at(Math.min(walk.length * 0.9999, Math.max(0, along)));
      const long = length * (0.45 + 0.75 * random() ** 1.3);
      const lean = turn + (random() - 0.5) * (0.25 + wild * 0.5);
      const wide = width * (0.6 + 0.6 * random());
      // No more than one so wide can bend without folding over itself.
      const most = long ** 2 / (8 * wide);
      const bends = (random() - 0.5) * long * (0.12 + wild * 0.35);
      const sway = Math.max(-most, Math.min(most, bends));
      const side = { x: -Math.sin(lean), y: -Math.cos(lean) };
      return made(
        (t) => {
          const off = Math.sin(t * Math.PI * 1.15) * sway;
          return {
            x: foot.x + Math.cos(lean) * long * t + side.x * off,
            y: foot.y - Math.sin(lean) * long * t + side.y * off,
          };
        },
        long,
        wide,
        0.72 + 0.28 * random(),
      );
    });
  });
}

/** How wide a flame is along it, 0–1 from its foot, of its widest. */
function girth(kind: FlameKind, t: number): number {
  if (t <= 0) return kind === 'candle' ? 0.504 : 0.67;
  if (t >= 1) return 0;
  return kind === 'candle'
    ? // A drop: round low down, drawn out to its tip.
      (0.45 + 0.55 * Math.sin(Math.min(1, t * 2.6) * (Math.PI / 2))) *
        (1 - t) ** 0.62 *
        1.12
    : (0.62 + 0.38 * Math.sin(Math.min(1, t * 3) * (Math.PI / 2))) *
        (1 - t) ** 0.72 *
        1.08;
}

/** The most `girth` is. */
const WIDEST = 1.12;

/** A function worked out once at so many places from `from` to `to`, and read between them: a power for every pixel is most of the work. */
function tabled(from: number, to: number, of: (x: number) => number) {
  const COUNT = 400;
  const each = COUNT / (to - from);
  const at = Float64Array.from({ length: COUNT + 1 }, (_, i) =>
    of(from + i / each),
  );
  return (x: number) => {
    const place = Math.min(COUNT - 1e-6, Math.max(0, (x - from) * each));
    const i = Math.floor(place);
    return at[i] + (at[i + 1] - at[i]) * (place - i);
  };
}

export type FlameField = {
  /** Where it is, in pixels of the picture, and how many of its own pixels one of those is. */
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
  /** How hot each is, 0–1, and how much it glows round it. */
  heat: Float32Array;
  glow: Float32Array;
};

/** The most pixels one is worked out in: fire is soft, and is laid on larger. */
const MOST = 700_000;
/** Across a flame this many of its own pixels are enough for the finest of its streaks. */
const ACROSS = 110;

/** How hot it is at each place round the flames; null when nothing burns. */
export function flameField(options: FlameOptions): FlameField | null {
  const spines = spinesOf(options).filter(
    ({ length, width }) => length > 0.5 && width > 0.5,
  );
  if (!spines.length) return null;
  const halo = options.width * (0.15 + (options.glow / 100) * 1.1);
  const wild = options.turbulence / 100;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = (spine: Spine) => spine.width * (0.6 + wild * 0.75) + halo + 2;
  for (const spine of spines) {
    const by = reach(spine);
    for (let i = 0; i <= PIECES; i++) {
      x0 = Math.min(x0, spine.xs[i] - by);
      x1 = Math.max(x1, spine.xs[i] + by);
      y0 = Math.min(y0, spine.ys[i] - by);
      y1 = Math.max(y1, spine.ys[i] + by);
    }
  }
  const scale = Math.min(
    1,
    ACROSS / options.width,
    Math.sqrt(MOST / ((x1 - x0) * (y1 - y0))),
  );
  const width = Math.max(1, Math.ceil((x1 - x0) * scale));
  const height = Math.max(1, Math.ceil((y1 - y0) * scale));
  const heat = new Float32Array(width * height);
  const glow = new Float32Array(width * height);
  const fine = 1.1 + (options.detail / 100) * 3.2;
  const candle = options.kind === 'candle';

  /** The nearest place on a flame's line: how far along it, straight across it, and past its ends. */
  const nearest = { along: 0, signed: 0, past: 0, off: 0 };
  /** One that rises hardly bends: from the piece found last, the nearest is always the next nearer one. */
  const rising = options.kind === 'rising';
  let last = 0;
  let near = 0;
  const lookAt = ({ xs, ys }: Spine, i: number, px: number, py: number) => {
    const ax = xs[i];
    const ay = ys[i];
    const dx = xs[i + 1] - ax;
    const dy = ys[i + 1] - ay;
    const long = dx * dx + dy * dy || 1e-9;
    let t = ((px - ax) * dx + (py - ay) * dy) / long;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - ax - dx * t;
    const ey = py - ay - dy * t;
    const far = ex * ex + ey * ey;
    if (far >= near) return false;
    near = far;
    last = i;
    nearest.along = (i + t) / PIECES;
    nearest.signed = (dx * ey - dy * ex) / Math.sqrt(long);
    return true;
  };
  const look = (spine: Spine, px: number, py: number) => {
    near = Infinity;
    if (rising) {
      const from = last;
      lookAt(spine, from, px, py);
      for (let i = from + 1; i < PIECES && lookAt(spine, i, px, py); i++);
      if (last === from) {
        for (let i = from - 1; i >= 0 && lookAt(spine, i, px, py); i--);
      }
    } else {
      for (let i = 0; i < PIECES; i++) lookAt(spine, i, px, py);
    }
    nearest.off = Math.sqrt(near);
    nearest.past =
      nearest.along <= 0 || nearest.along >= 1
        ? Math.sqrt(Math.max(0, near - nearest.signed ** 2))
        : 0;
  };
  /** The places of a grid of cells `size` of its own pixels wide within `by` of a flame. */
  const around = (
    spine: Spine,
    by: number,
    size: number,
    each: (column: number, row: number, px: number, py: number) => void,
  ) => {
    const { xs, ys } = spine;
    const k = scale / size;
    const most = { x: Math.ceil(width / size), y: Math.ceil(height / size) };
    const left = Math.max(0, Math.floor((Math.min(...xs) - by - x0) * k));
    const top = Math.max(0, Math.floor((Math.min(...ys) - by - y0) * k));
    const right = Math.min(most.x, Math.ceil((Math.max(...xs) + by - x0) * k));
    const bottom = Math.min(most.y, Math.ceil((Math.max(...ys) + by - y0) * k));
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        each(column, row, x0 + (column + 0.5) / k, y0 + (row + 0.5) / k);
      }
    }
  };

  // The glow is soft: worked out in cells, and laid on between them.
  const CELL = 4;
  const [across4, down4] = [Math.ceil(width / CELL), Math.ceil(height / CELL)];
  const cells = new Float32Array(across4 * down4);
  for (const spine of spines) {
    const by = reach(spine);
    const half = spine.width / 2;
    around(spine, by, CELL, (column, row, px, py) => {
      look(spine, px, py);
      const { along, signed, past, off } = nearest;
      if (off > by) return;
      const ends = 1 - (past / (half * 0.75)) ** 2;
      const edge =
        girth(options.kind, along) * half * Math.sqrt(Math.max(0, ends));
      const away = Math.max(0, Math.hypot(signed, past) - edge);
      const warm = Math.exp((-2.4 * away) / halo) * (1 - 0.6 * along) * 0.55;
      // Nothing of it at the edge of what is looked at.
      const fades = Math.min(1, (by - off) / (halo * 0.6 + 1));
      const i = row * across4 + column;
      cells[i] = Math.max(cells[i], warm * fades);
    });
  }
  for (let row = 0; row < height; row++) {
    const y = Math.min(down4 - 1, Math.max(0, (row + 0.5) / CELL - 0.5));
    const j = Math.min(down4 - 2, Math.floor(y));
    const v = down4 > 1 ? y - Math.max(0, j) : 0;
    const a = Math.max(0, j) * across4;
    const b = Math.min(down4 - 1, Math.max(0, j) + 1) * across4;
    for (let column = 0; column < width; column++) {
      const x = Math.min(across4 - 1, Math.max(0, (column + 0.5) / CELL - 0.5));
      const i = Math.floor(x);
      const u = x - i;
      const next = Math.min(across4 - 1, i + 1);
      const top = cells[a + i] + (cells[a + next] - cells[a + i]) * u;
      const low = cells[b + i] + (cells[b + next] - cells[b + i]) * u;
      glow[row * width + column] = top + (low - top) * v;
    }
  }

  const wide = tabled(0, 1, (t) => girth(options.kind, t));
  const full = tabled(0, 1, (a) => 1 - a ** 2.4);
  const cool = tabled(0, 2, (u) => 1 - 0.7 * u ** 1.1);
  for (const spine of spines) {
    const noise = noiseOf(spine.seed);
    // How often the noise turns along it: by how wide it is, so its tongues are round.
    const across = fine / spine.width;
    const half = spine.width / 2;
    const by = half * (1.12 + wild * 1.1);
    // How far to a side it is pulled at each place along it, and on past its tip.
    const ends = 1 + by / spine.length;
    const pull = tabled(
      0,
      ends,
      (along) =>
        (noise(along * spine.length * across * 0.55, 7.3) - 0.5) *
        2 *
        spine.width *
        wild *
        (candle ? 0.35 : 0.85) *
        along ** 1.25,
    );
    around(spine, by, 1, (column, row, px, py) => {
      look(spine, px, py);
      const { signed, past, off } = nearest;
      if (off > by) return;
      // A tongue can reach on past the tip: it goes on getting thinner there.
      const over = nearest.along >= 1;
      const along = nearest.along + (over ? past / spine.length : 0);
      const at = along * spine.length;
      // Past its foot it ends round, and cools on the way.
      const foot = over ? 1 : 1 - (past / (half * 0.85)) ** 2;
      if (foot <= 0) return;
      // Pulled about, the more the nearer its tip.
      const pulled = pull(along);
      const v = (signed - pulled) / half;
      // Wider than any is: nothing here, whatever the noise says.
      if (v > WIDEST || v < -WIDEST) return;
      const torn = noise(signed * across * 1.7 + 40, at * across * 0.8);
      const u = along + (torn - 0.5) * 0.34 * wild * (0.25 + along);
      const g = wide(u) * Math.sqrt(foot);
      const a = g > 0 ? Math.abs(v) / g : 1;
      if (a >= 1) return;
      const body = full(a) * foot;
      const cools = cool(u);
      // Streaks within, drawn out along it.
      const streak = noise(signed * across * 2.6 + 9, at * across * 0.35 + 3);
      const eaten =
        ((1 - torn) * (0.2 + 0.75 * Math.max(0, u)) +
          (1 - streak) * 0.55 * (0.5 + 0.5 * a)) *
        wild *
        (candle ? 0.25 : 1);
      const h = Math.min(
        1,
        Math.max(0, body * cools * 1.12 - eaten) *
          spine.heat *
          // Nothing of it at the edge of what is looked at.
          Math.min(1, ((by - off) / half) * 4),
      );
      const i = row * width + column;
      // Two together burn hotter, not white.
      heat[i] = Math.max(heat[i], h) + Math.min(heat[i], h) * 0.22;
    });
  }
  return { x: x0, y: y0, scale, width, height, heat, glow };
}

type Rgb = readonly [number, number, number];

/** Colors of fire by how hot: the edge, the flame, the middle; straight RGBA bytes. */
export function flamePixels(
  { heat, glow, width, height }: FlameField,
  { edge, flame, hot }: { edge: Rgb; flame: Rgb; hot: Rgb },
  glows: number,
): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(width * height * 4);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const ease = (from: number, to: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < heat.length; i++) {
    const h = heat[i];
    const g = glow[i] * (glows / 100);
    const body = ease(0.015, 0.3, h);
    const alpha = 1 - (1 - body) * (1 - g * 0.8);
    if (alpha <= 0) continue;
    const warm = ease(0.1, 0.5, h);
    const white = ease(0.5, 1.02, h);
    const p = i * 4;
    for (let c = 0; c < 3; c++) {
      const fire = mix(mix(edge[c], flame[c], warm), hot[c], white);
      // The glow is the flame's own color.
      const part = body / alpha;
      data[p + c] = mix(flame[c], fire, part);
    }
    data[p + 3] = alpha * 255;
  }
  return data;
}
