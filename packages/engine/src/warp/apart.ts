import { boxBlur } from '../core/pixels/box-blur';
import { SQUARE, type Steps } from '../selection/edging/plane';
import { distanceToShape } from '../style/alpha';
import type { ReadBox } from './read';
import { type Unsure, unsureOf } from './unsure';

/*
 * One person of a picture moved while what is behind them stays: the person
 * alone (their pixels without the background that shows through their soft
 * edge), and the background, gone on with under them: as far in from their
 * outline as it is seen that far out from it, mirrored along the lines that
 * run in under them, so a shelf or a horizon goes on straight. What comes out is
 * the person, wherever they were moved to, over that. Where nothing moved
 * and past the person every pixel is as it was. Pure.
 */

/** A part of a picture, whole: straight RGBA, and how much of each pixel is the person, 0–255. */
export type PersonOn = {
  pixels: Uint8ClampedArray;
  mask: ArrayLike<number>;
  width: number;
  height: number;
  /**
   * How far in from their edge the mask still says how much of a pixel is
   * them, in pixels: a strand of hair, but not a coat the model is half
   * sure of. Twice as far in it is all of it.
   */
  soft: number;
  /** Pixels round them whose color isn't the background's own yet: a camera's and a JPEG's own soft edge. */
  rim: number;
};

/** How far in someone's edge is soft, in cells of the grid people are found on: it is found again over two of them each side. */
const SOFT = 2.5;
const PEOPLE_CELLS = 256;
/** Pixels of the photo itself round someone whose color a camera and a JPEG spread. */
const RIM = 3;

/** How soft and how wide an edge is on a photo `scale` as large as it is, `short` pixels its shorter side then. */
export const edgeAt = (
  short: number,
  scale: number,
): Pick<PersonOn, 'soft' | 'rim'> => ({
  soft: (SOFT * short) / PEOPLE_CELLS,
  rim: Math.max(1, Math.round(RIM * scale)),
});

/** Fainter than this on a mask, a pixel is no one's: what finding an edge leaves here and there. */
export const FAINT = 10;

/** The outline is told on a grid at most this many cells across. */
const CELLS = 512;
/** It is evened over this many cells: which way is out of it turns gently. */
const EVEN = 2;
/**
 * The lines there are told over this many, the next the deeper in it is:
 * the farther out what is shown there lies, the less its way may turn from
 * one place to the next.
 */
const LINES = [4, 10, 25];
/** The outline is worked out this many cells round it. */
const ROUND = 12;
/** A line is followed this many times as far as it is straight out: farther off it may be another. */
const ALONG = 8;
/** As much as two places of one line are apart at least, 0–255. */
const ALIKE = 20;
/** How far out the background is asked, in what it would be mirrored: farther where someone is there. */
const OUT = [1, 1.4, 2, 3, 4.5];

/** What a pixel is of: the background, some of each, the person. */
const BEHIND = 0;
const EDGE = 1;
const SOLID = 2;
/** Bytes kept of an edge pixel: the person's own, straight RGBA, and the color behind it. */
const KEPT = 7;
/** At the rim, and found to be background; only while that is looked at. */
const PLAIN = 3;

/** How much a pixel of the background is another light than the next one, of most of them: its grain. */
function grainOf(
  { pixels, width, height }: PersonOn,
  zones: Uint8Array,
): number {
  const steps = new Uint32Array(256);
  let count = 0;
  const every = Math.max(1, Math.floor(Math.max(width, height) / 256));
  for (let y = 0; y < height; y += every) {
    for (let x = 0; x < width - 1; x += every) {
      const i = y * width + x;
      if (zones[i] || zones[i + 1]) continue;
      steps[Math.abs(pixels[i * 4 + 1] - pixels[i * 4 + 5])]++;
      count++;
    }
  }
  for (let step = 0, seen = 0; step < 256; step++) {
    seen += steps[step];
    if (seen * 2 >= count) return step;
  }
  return 0;
}

/**
 * The outline's grid: how deep in the person each cell is, in pixels, the
 * way straight out there, and the way the lines behind them run: as twice
 * its angle (a line has two ways), as long as it is sure, 0–1.
 */
type Outline = {
  cell: number;
  across: number;
  down: number;
  deep: Float32Array;
  outX: Float32Array;
  outY: Float32Array;
  lineX: Float32Array;
  lineY: Float32Array;
};

/** What each pixel is of; null when there is only the one, or the picture is see-through. */
function* zonesOf({
  pixels,
  mask,
  width,
  height,
  rim,
}: PersonOn): Steps<Uint8Array | null> {
  const zones = new Uint8Array(width * height);
  const across = Math.ceil(width / SQUARE);
  const down = Math.ceil(height / SQUARE);
  /** Whether any of each square is the person, and any not. */
  const some = new Uint8Array(across * down);
  let has = 0;
  for (let y = 0; y < height; y++) {
    if (!(y % SQUARE)) yield;
    const row = Math.floor(y / SQUARE) * across;
    let clear = 255;
    for (let k = (y * width + width) * 4 - 1; k > y * width * 4; k -= 4) {
      clear &= pixels[k];
    }
    if (clear < 255) return null;
    for (let sx = 0; sx < across; sx++) {
      let of = 0;
      const to = y * width + Math.min(width, (sx + 1) * SQUARE);
      for (let i = y * width + sx * SQUARE; i < to; i++) {
        const a = mask[i];
        if (a) {
          zones[i] = a === 255 ? SOLID : EDGE;
          of |= 1;
        } else of |= 2;
      }
      some[row + sx] |= of;
      has |= of;
    }
  }
  if (has !== 3) return null;
  // The rim, round what is next to it: only where both are near.
  const near = (sx: number, sy: number) => {
    let of = 0;
    for (let y = Math.max(0, sy - 1); y <= Math.min(down - 1, sy + 1); y++) {
      for (let x = Math.max(0, sx - 1); x <= Math.min(across - 1, sx + 1); x++)
        of |= some[y * across + x];
    }
    return of;
  };
  for (let sy = 0; sy < down; sy++) {
    yield;
    for (let sx = 0; sx < across; sx++) {
      if (!(some[sy * across + sx] & 2) || near(sx, sy) !== 3) continue;
      const right = Math.min(width, (sx + 1) * SQUARE);
      const bottom = Math.min(height, (sy + 1) * SQUARE);
      for (let y = sy * SQUARE; y < bottom; y++) {
        for (let x = sx * SQUARE; x < right; x++) {
          const i = y * width + x;
          if (zones[i]) continue;
          for (let k = 1; k <= rim; k++) {
            const l = x >= k;
            const r = x + k < width;
            const up = y >= k ? i - k * width : -1;
            const under = y + k < height ? i + k * width : -1;
            if (
              (l && mask[i - k]) ||
              (r && mask[i + k]) ||
              (up >= 0 &&
                (mask[up] || (l && mask[up - k]) || (r && mask[up + k]))) ||
              (under >= 0 &&
                (mask[under] ||
                  (l && mask[under - k]) ||
                  (r && mask[under + k])))
            ) {
              zones[i] = EDGE;
              break;
            }
          }
        }
      }
    }
  }
  return zones;
}

/**
 * How the background's light changes round the outline, summed up for each
 * cell (across by across, across by down, down by down): lines there change
 * it one way only.
 */
function* linesOf(
  pixels: Uint8ClampedArray,
  zones: Uint8Array,
  width: number,
  { cell, across, deep }: Pick<Outline, 'cell' | 'across' | 'deep'>,
): Steps<Float32Array> {
  const lines = new Float32Array(deep.length * 3);
  const height = zones.length / width;
  const light = (i: number) =>
    2 * pixels[i * 4] + 5 * pixels[i * 4 + 1] + pixels[i * 4 + 2];
  for (let k = 0; k < deep.length; k++) {
    if (!(k % across)) yield;
    if (deep[k] > cell || deep[k] < -ROUND * cell) continue;
    const left = Math.max(1, (k % across) * cell);
    const top = Math.max(1, Math.floor(k / across) * cell);
    const right = Math.min(width - 1, ((k % across) + 1) * cell);
    const bottom = Math.min(height - 1, (Math.floor(k / across) + 1) * cell);
    let [xx, xy, yy] = [0, 0, 0];
    for (let y = top; y < bottom; y++) {
      for (let x = left, i = y * width + left; x < right; x++, i++) {
        const [over, under] = [i - width, i + width];
        if (
          zones[over - 1] ||
          zones[over] ||
          zones[over + 1] ||
          zones[i - 1] ||
          zones[i + 1] ||
          zones[under - 1] ||
          zones[under] ||
          zones[under + 1]
        ) {
          continue;
        }
        // Sobel's weights: a line's way told over its pixels' steps.
        const down = light(under + 1) - light(over - 1);
        const up = light(over + 1) - light(under - 1);
        const dx = down + up + 2 * (light(i + 1) - light(i - 1));
        const dy = down - up + 2 * (light(under) - light(over));
        xx += dx * dx;
        xy += dx * dy;
        yy += dy * dy;
      }
    }
    lines[k * 3] = xx;
    lines[k * 3 + 1] = xy;
    lines[k * 3 + 2] = yy;
  }
  return lines;
}

const rise = (from: number, to: number, n: number) => {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The way the lines round a cell run, told by how the light changes there: twice its angle, as long as it is sure. */
function lineOf(lines: Float32Array, k: number): [number, number] {
  const [xx, xy, yy] = [lines[k * 3], lines[k * 3 + 1], lines[k * 3 + 2]];
  const apart = Math.hypot(xx - yy, 2 * xy);
  if (!apart) return [0, 0];
  // Along a line the light stays: across the way it changes most.
  const sure = rise(0.3, 0.7, apart / (xx + yy)) / apart;
  return [(yy - xx) * sure, -2 * xy * sure];
}

/** The outline on its grid, told by the cells that are all background. */
function* outlineOf(
  { pixels, width, height }: PersonOn,
  zones: Uint8Array,
): Steps<Outline> {
  const cell = Math.max(1, Math.ceil(Math.max(width, height) / CELLS));
  const across = Math.ceil(width / cell);
  const down = Math.ceil(height / cell);
  const count = across * down;
  /** How much of each cell is the person or their edge. */
  const theirs = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    if (!(y % SQUARE)) yield;
    const row = Math.floor(y / cell) * across;
    for (let i = 0, at = y * width; i < across; i++) {
      let of = 0;
      for (const to = Math.min((y + 1) * width, at + cell); at < to; at++) {
        if (zones[at]) of++;
      }
      theirs[row + i] += of;
    }
  }
  const inside = new Uint8ClampedArray(count);
  const outside = new Uint8ClampedArray(count);
  for (let j = 0, k = 0; j < down; j++) {
    const high = Math.min(cell, height - j * cell);
    for (let i = 0; i < across; i++, k++) {
      theirs[k] /= high * Math.min(cell, width - i * cell);
      if (theirs[k] >= 0.5) inside[k] = 255;
      else outside[k] = 255;
    }
  }
  yield;
  const size = { width: across, height: down };
  const toOut = distanceToShape({ data: outside, ...size });
  yield;
  const toIn = distanceToShape({ data: inside, ...size });
  const deep = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    // The outline runs between two cells: half a cell from either's middle.
    const by = inside[k] ? toOut[k] - 0.5 : 0.5 - toIn[k];
    // Within the cells it runs through, as much of them as is theirs says where.
    const here = Math.abs(by) < 1 ? theirs[k] - 0.5 : by;
    deep[k] = Math.min(4 * CELLS, Math.max(-4 * CELLS, here)) * cell;
  }
  boxBlur(deep, across, down, EVEN, 1);
  yield;
  const lines = yield* linesOf(pixels, zones, width, { cell, across, deep });
  const levels: Float32Array[] = [];
  for (const cells of LINES) {
    const over = lines.slice();
    boxBlur(over, across, down, cells, 3);
    levels.push(over);
    yield;
  }
  const outX = new Float32Array(count);
  const outY = new Float32Array(count);
  const lineX = new Float32Array(count);
  const lineY = new Float32Array(count);
  for (let j = 0, k = 0; j < down; j++) {
    if (!(j % SQUARE)) yield;
    const [above, below] = [j ? -across : 0, j < down - 1 ? across : 0];
    for (let i = 0; i < across; i++, k++) {
      // Nothing is asked well past them.
      if (deep[k] < -ROUND * cell) continue;
      const dx = deep[k - (i ? 1 : 0)] - deep[k + (i < across - 1 ? 1 : 0)];
      const dy = deep[k + above] - deep[k + below];
      const length = Math.hypot(dx, dy) || 1;
      outX[k] = dx / length;
      outY[k] = dy / length;
      // As many cells in as they are told over.
      let level = 0;
      while (level < LINES.length - 1 && deep[k] > LINES[level + 1] * cell) {
        level++;
      }
      const next = Math.min(LINES.length - 1, level + 1);
      const by = rise(LINES[level] * cell, LINES[next] * cell, deep[k]);
      const [x, y] = lineOf(levels[level], k);
      const [fx, fy] = lineOf(levels[next], k);
      lineX[k] = x + (fx - x) * by;
      lineY[k] = y + (fy - y) * by;
    }
  }
  return { cell, across, down, deep, outX, outY, lineX, lineY };
}

/** Catmull and Rom's weights of the four pixels round a place `t` between the middle two, into `to`. */
function weigh(t: number, to: Float64Array) {
  to[0] = ((-0.5 * t + 1) * t - 0.5) * t;
  to[1] = (1.5 * t - 2.5) * t * t + 1;
  to[2] = ((-1.5 * t + 2) * t + 0.5) * t;
  to[3] = (0.5 * t - 0.5) * t * t;
}

/** `at` turned back from the ends of a row of `length`, as often as it goes past them. */
const turnedBack = (at: number, length: number) => {
  const last = length - 1;
  if (last <= 0) return 0;
  const round = Math.abs(at) % (2 * last);
  return round > last ? 2 * last - round : round;
};

/** What is behind someone, and what works out a pixel of it that isn't yet (it is clear). */
export type Plate = {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  ask(x: number, y: number): void;
};

export class Apart {
  /** What is kept of the edge pixels, row by row, and which of them each row begins with. */
  private edges = new Uint8ClampedArray(0);
  private starts = new Uint32Array(0);
  /** As much as two places of one line are apart, 0–255: the background's grain, and a little. */
  private alike = ALIKE;
  /** What is behind the last place asked. */
  private readonly behind = new Float64Array(3);
  private readonly wide = new Float64Array(4);
  private readonly high = new Float64Array(4);

  private constructor(
    private readonly on: PersonOn,
    private readonly zones: Uint8Array,
    private readonly outline: Outline,
    /** Where it isn't clear what of it is them. */
    readonly unsure: Unsure | null,
  ) {}

  /**
   * An edge pixel well in from the outline is all theirs; one past the mask,
   * at the rim, only where it stands out from the background's own grain.
   */
  private *trimEdge(): Steps<void> {
    const { pixels, mask, width, height, soft } = this.on;
    const { zones, behind } = this;
    const grain = grainOf(this.on, zones);
    const most = Math.max(8, 4 * grain);
    this.alike = ALIKE + 4 * grain;
    for (let y = 0; y < height; y++) {
      if (!(y % SQUARE)) yield;
      for (let x = 0, i = y * width; x < width; x++, i++) {
        if (zones[i] !== EDGE) continue;
        if (mask[i]) {
          if (this.deepAt(x, y) >= 2 * soft) zones[i] = SOLID;
          continue;
        }
        this.lookBehind(x, y);
        const stands =
          Math.abs(pixels[i * 4] - behind[0]) > most ||
          Math.abs(pixels[i * 4 + 1] - behind[1]) > most ||
          Math.abs(pixels[i * 4 + 2] - behind[2]) > most;
        if (!stands) zones[i] = PLAIN;
      }
    }
    for (let i = 0; i < zones.length; i++) {
      if (zones[i] === PLAIN) zones[i] = BEHIND;
    }
  }

  /** The picture they are on. */
  get picture(): Uint8ClampedArray {
    return this.on.pixels;
  }

  /** What it keeps, in bytes. */
  get bytes(): number {
    const { pixels, mask } = this.on;
    return (
      pixels.byteLength +
      mask.length +
      this.zones.byteLength +
      this.edges.byteLength +
      9 * this.outline.deep.byteLength
    );
  }

  /** Tells them apart; null when all of it is the person, none is, or the picture is see-through. */
  static *of(on: PersonOn): Steps<Apart | null> {
    const zones = yield* zonesOf(on);
    if (!zones) return null;
    const outline = yield* outlineOf(on, zones);
    const unsure = yield* unsureOf({ ...on, cell: outline.cell });
    const apart = new Apart(on, zones, outline, unsure);
    yield* apart.trimEdge();
    yield* apart.keepEdges();
    return apart;
  }

  /** The picture between its pixels at (x, y), into `behind`; false when any it is told by isn't background. */
  private readBehind(x: number, y: number): boolean {
    const { pixels, width, height } = this.on;
    const { zones, behind } = this;
    if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return false;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const nearest = Math.round(y) * width + Math.round(x);
    if (zones[nearest] !== BEHIND) return false;
    const { wide, high } = this;
    weigh(x - x0, wide);
    weigh(y - y0, high);
    let r = 0;
    let g = 0;
    let b = 0;
    const isIn = x0 > 0 && y0 > 0 && x0 < width - 2 && y0 < height - 2;
    for (let j = 0; j < 4; j++) {
      const down = high[j];
      if (!down) continue;
      const row =
        (isIn ? y0 - 1 + j : Math.min(height - 1, Math.max(0, y0 - 1 + j))) *
        width;
      for (let i = 0; i < 4; i++) {
        const w = down * wide[i];
        if (!w) continue;
        let at =
          row +
          (isIn ? x0 - 1 + i : Math.min(width - 1, Math.max(0, x0 - 1 + i)));
        // Someone's pixel isn't the background's.
        if (zones[at] !== BEHIND) at = nearest;
        at *= 4;
        r += w * pixels[at];
        g += w * pixels[at + 1];
        b += w * pixels[at + 2];
      }
    }
    behind[0] = Math.min(255, Math.max(0, r));
    behind[1] = Math.min(255, Math.max(0, g));
    behind[2] = Math.min(255, Math.max(0, b));
    return true;
  }

  /** How deep in the person a place is, in pixels. */
  private deepAt(x: number, y: number): number {
    const { cell, across, down, deep } = this.outline;
    const fx = Math.min(across - 1, Math.max(0, (x + 0.5) / cell - 0.5));
    const fy = Math.min(down - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const a = j * across + i;
    const b = i < across - 1 ? a + 1 : a;
    const c = j < down - 1 ? across : 0;
    return (
      (deep[a] * (1 - u) + deep[b] * u) * (1 - v) +
      (deep[a + c] * (1 - u) + deep[b + c] * u) * v
    );
  }

  /** How far from a place it is out of the person one way; more than `most` where that is too far, or off the picture. */
  private wayOut(
    x: number,
    y: number,
    dx: number,
    dy: number,
    most: number,
  ): number {
    const { width, height, rim } = this.on;
    const { cell } = this.outline;
    for (let far = 0; far <= most; ) {
      const px = x + dx * far;
      const py = y + dy * far;
      if (px < 0 || py < 0 || px >= width || py >= height) break;
      const deep = this.deepAt(px, py) + rim;
      if (deep <= 0) return far;
      // Nothing is nearer than that, but for how coarse the grid is.
      far += Math.max(cell / 2, deep * 0.9);
    }
    return Number.POSITIVE_INFINITY;
  }

  /** The background as far out one way as the place is in, into `behind`; false when someone is there. */
  private mirrored(
    x: number,
    y: number,
    dx: number,
    dy: number,
    far: number,
  ): boolean {
    const { width, height } = this.on;
    for (const out of OUT) {
      const by = (2 * far + 1) * out;
      if (
        this.readBehind(
          turnedBack(x + dx * by, width),
          turnedBack(y + dy * by, height),
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /** The same along a line, where it is one: as light and as colored out there as where it comes out. */
  private goesOn(
    x: number,
    y: number,
    dx: number,
    dy: number,
    far: number,
  ): boolean {
    const { behind } = this;
    const out = far + 1;
    if (!this.readBehind(x + dx * out, y + dy * out)) return false;
    const r = behind[0];
    const g = behind[1];
    const b = behind[2];
    return (
      this.mirrored(x, y, dx, dy, far) &&
      Math.abs(behind[0] - r) <= this.alike &&
      Math.abs(behind[1] - g) <= this.alike &&
      Math.abs(behind[2] - b) <= this.alike
    );
  }

  /**
   * What is behind the person at a pixel, into `behind`: the background
   * mirrored at their outline, along the lines there where there are any,
   * straight out where not.
   */
  private lookBehind(x: number, y: number) {
    const { width, height, rim } = this.on;
    const { cell, across, down, outX, outY, lineX, lineY } = this.outline;
    const fx = Math.min(across - 1, Math.max(0, (x + 0.5) / cell - 0.5));
    const fy = Math.min(down - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const a = j * across + i;
    const b = i < across - 1 ? a + 1 : a;
    const c = j < down - 1 ? a + across : a;
    const d = c + (b - a);
    const wa = (1 - u) * (1 - v);
    const wb = u * (1 - v);
    const wc = (1 - u) * v;
    const wd = u * v;
    let ox = outX[a] * wa + outX[b] * wb + outX[c] * wc + outX[d] * wd;
    let oy = outY[a] * wa + outY[b] * wb + outY[c] * wc + outY[d] * wd;
    const straight = Math.sqrt(ox * ox + oy * oy) || 1;
    ox /= straight;
    oy /= straight;
    const near = Math.max(0, this.deepAt(x, y)) + rim;
    const cos = lineX[a] * wa + lineX[b] * wb + lineX[c] * wc + lineX[d] * wd;
    const sin = lineY[a] * wa + lineY[b] * wb + lineY[c] * wc + lineY[d] * wd;
    const sure = Math.sqrt(cos * cos + sin * sin);
    if (sure > 0.05) {
      const turn = Math.atan2(sin, cos) / 2;
      const lx = Math.cos(turn);
      const ly = Math.sin(turn);
      const one = lx * ox + ly * oy < 0 ? -1 : 1;
      let dx = ox + (one * lx - ox) * sure;
      let dy = oy + (one * ly - oy) * sure;
      const length = Math.sqrt(dx * dx + dy * dy) || 1;
      dx /= length;
      dy /= length;
      const most = ALONG * (near + cell);
      let far = this.wayOut(x, y, dx, dy, most);
      let way = 1;
      // Nearly along the outline: the other end of the line may be nearer.
      if (Math.abs(dx * ox + dy * oy) < 0.5) {
        const back = this.wayOut(x, y, -dx, -dy, Math.min(most, far));
        if (back < far) {
          far = back;
          way = -1;
        }
      }
      if (far <= most && this.goesOn(x, y, dx * way, dy * way, far)) return;
    }
    if (this.mirrored(x, y, ox, oy, near)) return;
    // Someone all the way out: the nearest there is, along the rows and columns.
    for (let r = 1; r < Math.max(width, height); r = Math.ceil(r * 1.3)) {
      for (const [ox, oy] of [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ]) {
        const [nx, ny] = [x + ox, y + oy];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (this.readBehind(nx, ny)) return;
      }
    }
  }

  /**
   * The person's own pixel at an edge: straight RGBA to `out` at `o`. As
   * much of them as the mask says, or as it takes for the pixel to be as it
   * is over what is behind it.
   */
  private own(x: number, y: number, out: Uint8ClampedArray, o: number) {
    const { pixels, mask, width, soft } = this.on;
    const at = y * width + x;
    this.lookBehind(x, y);
    const { behind } = this;
    const all = rise(soft, 2 * soft, this.deepAt(x, y));
    let alpha = Math.max(all, mask[at] / 255);
    for (let c = 0; c < 3; c++) {
      const is = pixels[at * 4 + c];
      const was = behind[c];
      if (is > was) alpha = Math.max(alpha, (is - was) / (255 - was));
      else if (is < was) alpha = Math.max(alpha, (was - is) / was);
    }
    const a = Math.round(alpha * 255);
    out[o + 3] = a;
    if (!a) return;
    const share = a / 255;
    for (let c = 0; c < 3; c++) {
      out[o + c] = (pixels[at * 4 + c] - (1 - share) * behind[c]) / share;
    }
  }

  /** What each edge pixel is of the person, and what is behind it: they are asked for twice. */
  private *keepEdges(): Steps<void> {
    const { width, height } = this.on;
    const { zones, behind } = this;
    this.starts = new Uint32Array(height + 1);
    let count = 0;
    for (let i = 0; i < zones.length; i++) {
      if (!(i % width)) this.starts[i / width] = count;
      if (zones[i] === EDGE) count++;
    }
    this.edges = new Uint8ClampedArray(count * KEPT);
    let o = 0;
    for (let y = 0; y < height; y++) {
      if (!(y % SQUARE)) yield;
      for (let x = 0, i = y * width; x < width; x++, i++) {
        if (zones[i] !== EDGE) continue;
        this.own(x, y, this.edges, o);
        this.edges[o + 4] = behind[0];
        this.edges[o + 5] = behind[1];
        this.edges[o + 6] = behind[2];
        o += KEPT;
      }
    }
  }

  /** Where what is kept of a row's edge pixels begins, from a column on. */
  private edgeFrom(y: number, left: number): number {
    const { zones } = this;
    let k = this.starts[y];
    for (let i = y * this.on.width, to = i + left; i < to; i++) {
      if (zones[i] === EDGE) k++;
    }
    return k * KEPT;
  }

  /** The person alone in a box of it: straight RGBA. */
  *alone(box: ReadBox): Steps<Uint8ClampedArray<ArrayBuffer>> {
    const { pixels, width } = this.on;
    const { zones, edges } = this;
    const wide = box.right - box.left;
    const out = new Uint8ClampedArray(wide * (box.bottom - box.top) * 4);
    for (let y = box.top; y < box.bottom; y++) {
      if (!(y % SQUARE)) yield;
      const row = y * width;
      const to = (y - box.top) * wide - box.left;
      let k = this.edgeFrom(y, box.left);
      for (let x = box.left; x < box.right; x++) {
        const zone = zones[row + x];
        if (zone === SOLID) {
          // As many as follow, at once.
          const from = x;
          while (x < box.right && zones[row + x] === SOLID) x++;
          out.set(
            pixels.subarray((row + from) * 4, (row + x) * 4),
            (to + from) * 4,
          );
          x--;
        } else if (zone === EDGE) {
          const o = (to + x) * 4;
          out[o] = edges[k];
          out[o + 1] = edges[k + 1];
          out[o + 2] = edges[k + 2];
          out[o + 3] = edges[k + 3];
          k += KEPT;
        }
      }
    }
    return out;
  }

  /** The person moved (`moved`: straight RGBA of a box, as `alone` read elsewhere) over what is behind them, in place. */
  *over(box: ReadBox, moved: Uint8ClampedArray): Steps<void> {
    const { pixels, width } = this.on;
    const { zones, behind, edges } = this;
    const wide = box.right - box.left;
    for (let y = box.top; y < box.bottom; y++) {
      if (!(y % SQUARE)) yield;
      const row = y * width;
      let o = (y - box.top) * wide * 4;
      let next = this.edgeFrom(y, box.left);
      for (let x = box.left; x < box.right; x++, o += 4) {
        const zone = zones[row + x];
        const k = next;
        if (zone === EDGE) next += KEPT;
        const a = moved[o + 3];
        if (a === 255) continue;
        const at = (row + x) * 4;
        moved[o + 3] = 255;
        // Nothing moved there: the pixel as it was.
        const stays =
          zone === BEHIND
            ? !a
            : zone === EDGE &&
              edges[k + 3] === a &&
              (!a ||
                (edges[k] === moved[o] &&
                  edges[k + 1] === moved[o + 1] &&
                  edges[k + 2] === moved[o + 2]));
        if (stays) {
          moved[o] = pixels[at];
          moved[o + 1] = pixels[at + 1];
          moved[o + 2] = pixels[at + 2];
          continue;
        }
        if (zone === SOLID) this.lookBehind(x, y);
        const by = zone === BEHIND ? pixels : zone === EDGE ? edges : behind;
        const from = zone === BEHIND ? at : zone === EDGE ? k + 4 : 0;
        const share = a / 255;
        moved[o] = moved[o] * share + by[from] * (1 - share);
        moved[o + 1] = moved[o + 1] * share + by[from + 1] * (1 - share);
        moved[o + 2] = moved[o + 2] * share + by[from + 2] * (1 - share);
      }
    }
  }

  /**
   * What is behind the person, all over, straight RGBA: the picture where
   * they aren't, theirs behind their edge, and clear where they are whole,
   * which is worked out once it is asked for (`ask`), if ever.
   */
  plate(): Plate {
    const { pixels, width, height } = this.on;
    const { zones, behind, edges } = this;
    const out = new Uint8ClampedArray(pixels);
    for (let i = 0, k = 0; i < zones.length; i++) {
      if (zones[i] === SOLID) out[i * 4 + 3] = 0;
      if (zones[i] !== EDGE) continue;
      out[i * 4] = edges[k + 4];
      out[i * 4 + 1] = edges[k + 5];
      out[i * 4 + 2] = edges[k + 6];
      k += KEPT;
    }
    return {
      pixels: out,
      ask: (x, y) => {
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        const o = (y * width + x) * 4;
        if (out[o + 3]) return;
        this.lookBehind(x, y);
        out[o] = behind[0];
        out[o + 1] = behind[1];
        out[o + 2] = behind[2];
        out[o + 3] = 255;
      },
    };
  }
}
