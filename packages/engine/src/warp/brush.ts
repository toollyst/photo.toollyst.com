import type { LiquifyMode, Stroke } from '../core/types';
import { FIELD_SIDE, fieldSize, type LiquifyField, readCells } from './field';

/*
 * Liquify's brushes: strokes that move the picture instead of painting on
 * it. Each dab changes the field so that the picture shows what it showed a
 * little way off: D'(p) = D(p − δ) − δ, with δ how far the dab moves the
 * spot at p (along the stroke for a push, to a side of it for a push left
 * or right, out from or in to the brush's middle for bloat and pucker,
 * round it for a twirl). Restore shrinks D back toward nothing, smooth
 * brings it to what it is round it, and freeze holds a place: no dab after
 * it moves that, until it is thawed. Plain typed arrays, so the workers and
 * the tests run the same code.
 *
 * A stroke can be gone on with as the hand draws it (`goOn`): each part laid
 * once, the end of it, which a longer stroke doesn't have, taken back first.
 */

/** Strength 1–100 as a share of the most a dab moves things. */
const BLOAT = 0.25;
const TWIRL = 0.15;
const RESTORE = 0.5;
const SMOOTH = 0.5;
/** Smooth looks this far round a spot, in brush radii. */
const ROUND = 0.4;
/** A brush is this many cells from its middle to its edge at least, on a finer field if it takes one. */
const FINE = 4;
const FINEST = 4;
/** What is brought back to so near where it was is there, in cells. */
const THERE = 0.004;

export type BrushRules = {
  /** The layer was made since brushes are laid as finely as they are now: small ones on a finer field, a press held goes on. */
  sharp?: boolean;
  /** What is at the picture's edges stays on them. */
  pinned?: boolean;
};

/** Modes that go on while the brush is held where it is. */
const HOLDS: ReadonlySet<LiquifyMode> = new Set([
  'bloat',
  'pucker',
  'twirl',
  'untwirl',
  'restore',
  'smooth',
]);

/** Modes that move nothing: they say what is held where it is. */
export const HOLDING: ReadonlySet<LiquifyMode> = new Set([
  'freeze',
  'thaw',
  'invert',
]);

const DRAGS: ReadonlySet<LiquifyMode> = new Set([
  'push',
  'push-left',
  'push-right',
]);

/** How far a stroke is laid. */
type Laid = {
  /** Points gone by. */
  points: number;
  /** The last dab, and how far the stroke has gone since. */
  x: number;
  y: number;
  since: number;
  /** What the cells held before its end, which a longer one doesn't have: their box, and each plane's. */
  before: { box: Box; planes: Float32Array[] } | null;
};

type Box = readonly [left: number, top: number, right: number, bottom: number];

/** The longer side of the field strokes are laid on: finer for a small brush. The strokes alone say it, so a copy of the photo has the same. */
export function sideFor(
  strokes: readonly Pick<Stroke, 'size'>[],
  width: number,
  height: number,
  { sharp }: BrushRules,
): number {
  if (!sharp) return FIELD_SIDE;
  const size = fieldSize(width, height);
  const short = Math.min(size.width, size.height);
  let least = Number.POSITIVE_INFINITY;
  for (const each of strokes) least = Math.min(least, each.size);
  const cells = ((least / 100) * short) / 2;
  let times = 1;
  while (times < FINEST && cells * times < FINE) times *= 2;
  return FIELD_SIDE * times;
}

/** What strokes laid so far made: a field and the cells held in place. */
export type Bent = LiquifyField & {
  /** How far each cell is held where it is, 0–1; null when none is. */
  held: Float32Array | null;
};

export const copyOf = (bent: Bent): Bent => ({
  ...bent,
  dx: bent.dx.slice(),
  dy: bent.dy.slice(),
  held: bent.held?.slice() ?? null,
  touched: [...bent.touched],
});

/** A field nothing has touched. */
export function untouched(width: number, height: number, side: number): Bent {
  const size = fieldSize(width, height, side);
  const cells = size.width * size.height;
  return {
    ...size,
    dx: new Float32Array(cells),
    dy: new Float32Array(cells),
    held: null,
    touched: [size.width, size.height, -1, -1],
  };
}

export class FieldBrush {
  /** The cells the dabs since `takeChanged` may have changed. */
  private changed: [number, number, number, number] | null = null;

  constructor(
    readonly bent: Bent,
    private readonly rules: BrushRules = {},
  ) {}

  /** Lays a whole stroke. */
  lay(stroke: Stroke) {
    this.goOn(stroke, null);
  }

  /** The box of cells changed since this was asked last; null when none was. */
  takeChanged(): Box | null {
    const { changed } = this;
    this.changed = null;
    return changed;
  }

  /**
   * Lays what a stroke has more than `laid` says, and gives back how far it
   * is laid now: the same field as the whole stroke laid at once.
   */
  goOn(stroke: Stroke, laid: Laid | null): Laid {
    const { width: fw, height: fh } = this.bent;
    const mode = stroke.mode ?? 'push';
    const short = Math.min(fw, fh);
    const { points } = stroke;
    const count = points.length / 2;
    // As small as a pixel across, as Photoshop's smallest brush.
    const full = Math.max(0.5, ((stroke.size / 100) * short) / 2);
    // Older layers took no notice of these.
    const { sharp } = this.rules;
    const press = sharp ? stroke.pressure : undefined;
    const { pressureSize, pressureOpacity } = (sharp && stroke.brush) || {};
    const pressed = (at: number) => press?.[Math.min(at, count - 1)] ?? 1;
    const strength = (stroke.strength ?? 50) / 100;
    const soft = sharp ? Math.min(100, stroke.soft ?? 100) / 100 : 1;
    const drags = DRAGS.has(mode);
    if (laid?.before) this.putBack(laid.before);
    const now: Laid = laid
      ? { ...laid, before: null }
      : {
          points: 1,
          x: points[0] * fw,
          y: points[1] * fh,
          since: 0,
          before: null,
        };
    /** A dab at (x, y), `by` of the way from the point before to `at`. */
    const dab = (x: number, y: number, at: number, by: number) => {
      const p = press ? pressed(at - 1) * (1 - by) + pressed(at) * by : 1;
      this.dab(
        x,
        y,
        pressureSize ? Math.max(0.5, full * p) : full,
        mode,
        pressureOpacity ? strength * p : strength,
        soft,
        x - now.x,
        y - now.y,
      );
      now.x = x;
      now.y = y;
    };
    const spacing = Math.max(0.5, full / 4);
    if (!laid && !drags) dab(now.x, now.y, 0, 0);
    for (; now.points < count; now.points++) {
      const i = now.points * 2;
      const ax = points[i - 2] * fw;
      const ay = points[i - 1] * fh;
      const bx = points[i] * fw;
      const by = points[i + 1] * fh;
      const length = Math.hypot(bx - ax, by - ay);
      if (!length && sharp && HOLDS.has(mode)) {
        dab(bx, by, now.points, 1);
        continue;
      }
      let at = spacing - now.since;
      while (at <= length) {
        const x = ax + ((bx - ax) * at) / length;
        const y = ay + ((by - ay) * at) / length;
        dab(x, y, now.points, at / length);
        at += spacing;
      }
      now.since = length - (at - spacing);
    }
    // A push takes the picture all the way to where the stroke ends.
    const endX = points[points.length - 2] * fw;
    const endY = points[points.length - 1] * fh;
    if (drags && (endX !== now.x || endY !== now.y)) {
      const { x, y } = now;
      const before = this.keep(endX, endY, full);
      dab(endX, endY, count - 1, 1);
      return { ...now, x, y, before };
    }
    return now;
  }

  private boxOf(cx: number, cy: number, radius: number): Box {
    const { width, height } = this.bent;
    return [
      Math.max(0, Math.floor(cx - radius)),
      Math.max(0, Math.floor(cy - radius)),
      Math.min(width - 1, Math.ceil(cx + radius)),
      Math.min(height - 1, Math.ceil(cy + radius)),
    ];
  }

  private keep(cx: number, cy: number, radius: number): Laid['before'] {
    const box = this.boxOf(cx, cy, radius);
    const [left, top, right, bottom] = box;
    if (left > right || top > bottom) return null;
    const { width, dx, dy } = this.bent;
    const planes = [dx, dy].map((plane) => {
      const wide = right - left + 1;
      const out = new Float32Array(wide * (bottom - top + 1));
      for (let y = top; y <= bottom; y++) {
        const from = y * width + left;
        out.set(plane.subarray(from, from + wide), (y - top) * wide);
      }
      return out;
    });
    return { box, planes };
  }

  private putBack({ box, planes }: NonNullable<Laid['before']>) {
    const [left, top, right] = box;
    const wide = right - left + 1;
    const { width, dx, dy } = this.bent;
    for (const [k, plane] of [dx, dy].entries()) {
      const kept = planes[k];
      for (let row = 0; row * wide < kept.length; row++) {
        plane.set(
          kept.subarray(row * wide, (row + 1) * wide),
          (top + row) * width + left,
        );
      }
    }
    this.change(box);
  }

  private change([left, top, right, bottom]: Box) {
    const was = this.changed;
    this.changed = was
      ? [
          Math.min(was[0], left),
          Math.min(was[1], top),
          Math.max(was[2], right),
          Math.max(was[3], bottom),
        ]
      : [left, top, right, bottom];
  }

  private dab(
    cx: number,
    cy: number,
    radius: number,
    mode: LiquifyMode,
    k: number,
    soft: number,
    mx: number,
    my: number,
  ) {
    const { bent } = this;
    const { width: fw, height: fh, dx, dy } = bent;
    const box = this.boxOf(cx, cy, radius);
    const [left, top, right, bottom] = box;
    if (left > right || top > bottom) return;
    /** How much of a dab is at a cell so far from its middle (squared, of its radius squared): all of it as far as it is hard. */
    const hard = 1 - soft;
    const share = (d2: number) => {
      if (!hard) return (1 - d2) ** 2;
      const past = (Math.sqrt(d2) - hard) / soft;
      return past <= 0 ? 1 : (1 - past * past) ** 2;
    };
    const r2 = radius * radius;
    if (HOLDING.has(mode)) {
      if (!bent.held) {
        if (mode === 'thaw') return;
        bent.held = new Float32Array(fw * fh);
      }
      const { held } = bent;
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
          if (d2 >= r2) continue;
          const f = share(d2 / r2) * k;
          const at = y * fw + x;
          held[at] =
            mode === 'freeze'
              ? Math.max(held[at], f)
              : mode === 'thaw'
                ? Math.min(held[at], 1 - f)
                : held[at] + (1 - 2 * held[at]) * f;
        }
      }
      return;
    }
    const { held } = bent;
    const drags = DRAGS.has(mode);
    const reach = drags
      ? Math.hypot(mx, my) * k
      : mode === 'restore'
        ? 0
        : mode === 'smooth'
          ? radius * ROUND
          : radius * Math.max(BLOAT, TWIRL) * k;
    // What the field held before this dab, around where it reads from.
    const pad = Math.ceil(reach) + 2;
    const sl = Math.max(0, left - pad);
    const st = Math.max(0, top - pad);
    const sw = Math.min(fw - 1, right + pad) - sl + 1;
    const sh = Math.min(fh - 1, bottom + pad) - st + 1;
    const ox = new Float32Array(sw * sh);
    const oy = new Float32Array(sw * sh);
    if (mode !== 'restore') {
      for (let y = 0; y < sh; y++) {
        const from = (st + y) * fw + sl;
        ox.set(dx.subarray(from, from + sw), y * sw);
        oy.set(dy.subarray(from, from + sw), y * sw);
      }
    }
    const [meanX, meanY] =
      mode === 'smooth'
        ? [ox, oy].map((plane) =>
            means(plane, sw, sh, Math.max(1, Math.round(radius * ROUND))),
          )
        : [ox, oy];
    const { pinned, sharp } = this.rules;
    /** How much of a dab is left this near the picture's edges, across them. */
    const near = (at: number, end: number) => {
      const t = Math.min(1, Math.min(at, end - at) / radius);
      return t * t * (3 - 2 * t);
    };
    let moved = false;
    for (let y = top; y <= bottom; y++) {
      const py = y + 0.5;
      const nearY = pinned ? near(py, fh) : 1;
      for (let x = left; x <= right; x++) {
        const px = x + 0.5;
        const d2 = (px - cx) ** 2 + (py - cy) ** 2;
        if (d2 >= r2) continue;
        const index = y * fw + x;
        const free = held ? 1 - held[index] : 1;
        if (!free) continue;
        const f = share(d2 / r2) * free;
        if (mode === 'restore') {
          const keep = 1 - f * k * RESTORE;
          dx[index] *= keep;
          dy[index] *= keep;
          if (
            sharp &&
            Math.abs(dx[index]) < THERE &&
            Math.abs(dy[index]) < THERE
          ) {
            dx[index] = 0;
            dy[index] = 0;
          }
          moved = true;
          continue;
        }
        if (mode === 'smooth') {
          const at = (y - st) * sw + x - sl;
          const by = f * k * SMOOTH;
          dx[index] += (meanX[at] - dx[index]) * by;
          dy[index] += (meanY[at] - dy[index]) * by;
          moved = true;
          continue;
        }
        let sx = 0;
        let sy = 0;
        if (mode === 'push') {
          sx = mx * f * k;
          sy = my * f * k;
        } else if (mode === 'push-left') {
          sx = my * f * k;
          sy = -mx * f * k;
        } else if (mode === 'push-right') {
          sx = -my * f * k;
          sy = mx * f * k;
        } else if (mode === 'bloat' || mode === 'pucker') {
          const s = (mode === 'bloat' ? 1 : -1) * f * k * BLOAT;
          sx = (px - cx) * s;
          sy = (py - cy) * s;
        } else {
          // Twirl: read from a little way back round the middle.
          const angle = (mode === 'twirl' ? -1 : 1) * f * k * TWIRL;
          const rx = px - cx;
          const ry = py - cy;
          sx = px - (cx + rx * Math.cos(angle) - ry * Math.sin(angle));
          sy = py - (cy + rx * Math.sin(angle) + ry * Math.cos(angle));
        }
        if (pinned) {
          sx *= near(px, fw);
          sy *= nearY;
        }
        if (!sx && !sy) continue;
        const qx = px - sx - sl;
        const qy = py - sy - st;
        dx[index] = readCells(ox, sw, sh, qx, qy) - sx;
        dy[index] = readCells(oy, sw, sh, qx, qy) - sy;
        moved = true;
      }
    }
    if (!moved) return;
    this.change(box);
    const { touched } = bent;
    touched[0] = Math.min(touched[0], left);
    touched[1] = Math.min(touched[1], top);
    touched[2] = Math.max(touched[2], right);
    touched[3] = Math.max(touched[3], bottom);
  }
}

/** Each cell's mean over the square of cells `reach` round it, as much of it as there is. */
function means(
  plane: Float32Array,
  width: number,
  height: number,
  reach: number,
): Float32Array {
  const span = width + 1;
  const sums = new Float64Array(span * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += plane[y * width + x];
      sums[(y + 1) * span + x + 1] = sums[y * span + x + 1] + row;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - reach) * span;
    const low = Math.min(height, y + reach + 1) * span;
    const rows = (low - top) / span;
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - reach);
      const right = Math.min(width, x + reach + 1);
      out[y * width + x] =
        (sums[low + right] -
          sums[low + left] -
          sums[top + right] +
          sums[top + left]) /
        (rows * (right - left));
    }
  }
  return out;
}
