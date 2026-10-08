import { fieldSize, type LiquifyField } from '../../render/liquify';
import {
  CHIN,
  type FaceParts,
  faceParts,
  MOUTH_CORNERS,
  type Point,
} from './points';

/*
 * Reshaping a face is liquify with the strokes worked out from the face: the
 * settings move points of the face (the outline in for a slimmer face, the
 * eyes out from their middles), and a smooth field carries the picture with
 * them while the eyes, nose and mouth and everything round the head hold
 * still. The field is the same LiquifyField the liquify layer reads through,
 * on its grid (longer side FIELD_SIDE), so a preview and the full-size result
 * bend the same. Plain arithmetic, so the worker and the tests run it alike.
 */

/** Each setting −100–100; 0 leaves that part as it is. */
export type FaceShape = {
  width: number;
  jawline: number;
  chin: number;
  forehead: number;
  head: number;
  eyeSize: number;
  eyeDistance: number;
  smile: number;
  mouthWidth: number;
};

/** The most each setting moves things at ±100, as a share of the part's size. */
const MOST = {
  width: 0.12,
  jawline: 0.18,
  chin: 0.12,
  forehead: 0.1,
  head: 0.15,
  eyeSize: 0.4,
  eyeDistance: 0.06,
  smile: 0.6,
  mouthWidth: 0.18,
};

type Vec = Point;
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const along = (u: Vec, k: number): Vec => ({ x: u.x * k, y: u.y * k });
const mean = (points: readonly Vec[]): Vec => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smoothstep = (from: number, to: number, n: number) => {
  const t = clamp01((n - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** The face's own axes: across (`u`) and down (`v`), so a tilted face bends along itself. */
type Axes = { center: Vec; u: Vec; v: Vec; a: number; b: number };

function axesOf(parts: FaceParts): Axes {
  const center = mean(parts.oval);
  const down = sub(parts.oval[CHIN], parts.oval[0]);
  const length = Math.hypot(down.x, down.y) || 1;
  const v = { x: down.x / length, y: down.y / length };
  const u = { x: v.y, y: -v.x };
  let a = 0;
  let b = 0;
  for (const p of parts.oval) {
    a = Math.max(a, Math.abs(dot(sub(p, center), u)));
    b = Math.max(b, Math.abs(dot(sub(p, center), v)));
  }
  return { center, u, v, a: a || 1, b: b || 1 };
}

/** A point that moves by `by`, pulling the picture round it within `sigma`. */
type Handle = { at: Vec; by: Vec; sigma: number };

/** Where the outline's points go for the shape settings. */
function outlineHandles(parts: FaceParts, axes: Axes, shape: FaceShape) {
  const { center, u, v, a, b } = axes;
  const sigma = 0.3 * a;
  return parts.oval.map((p): Handle => {
    const x = dot(sub(p, center), u);
    const y = dot(sub(p, center), v);
    const nx = x / a;
    const ny = y / b;
    // The forehead keeps its width; the sides and jaw take it.
    const sides = 1 - smoothstep(0.3, 1, -ny);
    const jaw = smoothstep(0, 0.85, ny);
    const across =
      x * (MOST.width * (shape.width / 100) * sides) +
      x * (MOST.jawline * (shape.jawline / 100) * jaw);
    const chin = Math.exp(-((nx / 0.35) ** 2)) * Math.max(0, ny) ** 2;
    const top = Math.exp(-((nx / 0.6) ** 2)) * Math.max(0, -ny) ** 2;
    const down =
      b * MOST.chin * (shape.chin / 100) * chin -
      b * MOST.forehead * (shape.forehead / 100) * top;
    const by = { x: u.x * across + v.x * down, y: u.y * across + v.y * down };
    return { at: p, by, sigma };
  });
}

/** Where the lips' points go for the mouth settings. */
function lipHandles(parts: FaceParts, axes: Axes, shape: FaceShape) {
  const { u, v } = axes;
  const middle = mean(parts.lips);
  const [left, right] = MOUTH_CORNERS.map((i) => parts.lips[i]);
  const half = Math.abs(dot(sub(right, left), u)) / 2 || 1;
  const sigma = 0.45 * half;
  return {
    middle,
    half,
    handles: parts.lips.map((p): Handle => {
      const x = dot(sub(p, middle), u);
      const corner = (Math.abs(x) / half) ** 2;
      const across = x * MOST.mouthWidth * (shape.mouthWidth / 100);
      const up = half * MOST.smile * (shape.smile / 100) * corner;
      return {
        at: p,
        by: { x: u.x * across - v.x * up, y: u.y * across - v.y * up },
        sigma,
      };
    }),
  };
}

/** Points round an ellipse that hold still, so a change stays near its part. */
function ring(
  center: Vec,
  axes: Axes,
  ra: number,
  rb: number,
  count: number,
  sigma: number,
): Handle[] {
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2;
    const x = Math.cos(t) * ra;
    const y = Math.sin(t) * rb;
    return {
      at: {
        x: center.x + axes.u.x * x + axes.v.x * y,
        y: center.y + axes.u.y * x + axes.v.y * y,
      },
      by: { x: 0, y: 0 },
      sigma,
    };
  });
}

const still = (at: Vec, sigma: number): Handle => ({
  at,
  by: { x: 0, y: 0 },
  sigma,
});

const moves = (handles: readonly Handle[]) =>
  handles.some((h) => Math.abs(h.by.x) > 1e-6 || Math.abs(h.by.y) > 1e-6);

/**
 * How far the spot at `q` reads from, for handles that move: each pulls the
 * picture from where it was to where it goes, weighted by closeness to where
 * it goes, and the still ones weigh against them (`max(1, Σw)`), so the
 * field fades to nothing away from the moving parts.
 */
function readFrom(handles: readonly Handle[], q: Vec, out: Vec) {
  let wx = 0;
  let wy = 0;
  let weight = 0;
  for (const { at, by, sigma } of handles) {
    const tx = at.x + by.x - q.x;
    const ty = at.y + by.y - q.y;
    const d2 = tx * tx + ty * ty;
    const s2 = 2 * sigma * sigma;
    if (d2 > 9 * s2) continue;
    const w = Math.exp(-d2 / s2);
    wx -= w * by.x;
    wy -= w * by.y;
    weight += w;
  }
  const k = Math.max(1, weight);
  out.x += wx / k;
  out.y += wy / k;
}

/** A part scaled about `center` by `scale`, fading out from `inner` to `outer` (ellipse units). */
type Swell = {
  center: Vec;
  scale: number;
  ra: number;
  rb: number;
  inner: number;
  outer: number;
};

/** A part shifted by `by`, fading out from its middle to `radius`. */
type Shift = { center: Vec; by: Vec; radius: number };

/** Everything the settings do to one face, ready to read anywhere. */
type Plan = {
  passes: Handle[][];
  swells: Swell[];
  shifts: Shift[];
  axes: Axes;
  /** Half the side of the square round the face the field can change, in px. */
  reach: number;
};

function planOf(parts: FaceParts, shape: FaceShape): Plan | null {
  const axes = axesOf(parts);
  const { a, b, u, v, center } = axes;
  const eyes = parts.eyes.map((eye) => {
    const middle = mean(eye);
    const radius =
      Math.max(...eye.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y))) ||
      1;
    return { middle, radius };
  });
  const passes: Handle[][] = [];
  const outline = outlineHandles(parts, axes, shape);
  if (moves(outline)) {
    const lips = mean(parts.lips);
    passes.push([
      ...outline,
      ...eyes.map((eye) => still(eye.middle, 0.3 * a)),
      still(parts.nose, 0.3 * a),
      still(lips, 0.3 * a),
      ...ring(center, axes, 1.7 * a, 1.7 * b, 28, 0.4 * a),
    ]);
  }
  const mouth = lipHandles(parts, axes, shape);
  if (moves(mouth.handles)) {
    passes.push([
      ...mouth.handles,
      still(parts.nose, 0.5 * mouth.half),
      still(parts.oval[CHIN], 0.5 * mouth.half),
      ...eyes.map((eye) => still(eye.middle, 0.5 * mouth.half)),
      ...ring(
        mouth.middle,
        axes,
        1.9 * mouth.half,
        1.4 * mouth.half,
        12,
        0.5 * mouth.half,
      ),
    ]);
  }
  const swells: Swell[] = [];
  if (shape.eyeSize) {
    for (const eye of eyes) {
      swells.push({
        center: eye.middle,
        scale: 1 + MOST.eyeSize * (shape.eyeSize / 100),
        ra: 2 * eye.radius,
        rb: 2 * eye.radius,
        inner: 0.5,
        outer: 1,
      });
    }
  }
  if (shape.head) {
    swells.push({
      center: { x: center.x + v.x * 0.3 * b, y: center.y + v.y * 0.3 * b },
      scale: 1 + MOST.head * (shape.head / 100),
      ra: a * 1.15,
      rb: b * 1.15,
      inner: 1,
      outer: 1.7,
    });
  }
  const shifts: Shift[] = [];
  if (shape.eyeDistance) {
    const gap = Math.hypot(
      eyes[1].middle.x - eyes[0].middle.x,
      eyes[1].middle.y - eyes[0].middle.y,
    );
    for (const eye of eyes) {
      const side = Math.sign(dot(sub(eye.middle, center), u)) || 1;
      shifts.push({
        center: eye.middle,
        by: along(u, side * gap * MOST.eyeDistance * (shape.eyeDistance / 100)),
        radius: 2.2 * eye.radius,
      });
    }
  }
  if (!passes.length && !swells.length && !shifts.length) return null;
  return { passes, swells, shifts, axes, reach: 2.2 * Math.max(a, b) };
}

function swellAt(swell: Swell, axes: Axes, q: Vec, out: Vec) {
  const d = sub(q, swell.center);
  const r = Math.hypot(dot(d, axes.u) / swell.ra, dot(d, axes.v) / swell.rb);
  if (r >= swell.outer) return;
  const k =
    (1 / swell.scale - 1) * (1 - smoothstep(swell.inner, swell.outer, r));
  out.x += d.x * k;
  out.y += d.y * k;
}

function shiftAt(shift: Shift, q: Vec, out: Vec) {
  const t =
    Math.hypot(q.x - shift.center.x, q.y - shift.center.y) / shift.radius;
  if (t >= 1) return;
  const k = 1 - smoothstep(0.5, 1, t);
  out.x -= shift.by.x * k;
  out.y -= shift.by.y * k;
}

/** How far the spot at `q` (px) reads from, in px, under a plan. */
function displacementAt(plan: Plan, q: Vec): Vec {
  const out = { x: 0, y: 0 };
  for (const pass of plan.passes) readFrom(pass, q, out);
  for (const swell of plan.swells) swellAt(swell, plan.axes, q, out);
  for (const shift of plan.shifts) shiftAt(shift, q, out);
  return out;
}

/** Cells between the spots the field is worked out at. */
const STEP = 4;

/** True when every setting is 0. */
export const isPlainShape = (shape: FaceShape) =>
  Object.values(shape).every((n) => !n);

/**
 * The field the face's settings make on an image of `width` × `height` (any
 * scale: the points are 0–1 of the image). Null when nothing moves, or the
 * face has no points.
 */
export function faceField(
  points: readonly number[],
  shape: FaceShape,
  width: number,
  height: number,
): LiquifyField | null {
  if (isPlainShape(shape)) return null;
  const parts = faceParts(points, width, height);
  if (!parts) return null;
  const plan = planOf(parts, shape);
  if (!plan) return null;
  const size = fieldSize(width, height);
  const kx = size.width / width;
  const ky = size.height / height;
  const dx = new Float32Array(size.width * size.height);
  const dy = new Float32Array(size.width * size.height);
  const { center } = plan.axes;
  const left = Math.max(0, Math.floor((center.x - plan.reach) * kx));
  const right = Math.min(
    size.width - 1,
    Math.ceil((center.x + plan.reach) * kx),
  );
  const top = Math.max(0, Math.floor((center.y - plan.reach) * ky));
  const bottom = Math.min(
    size.height - 1,
    Math.ceil((center.y + plan.reach) * ky),
  );
  if (left > right || top > bottom) return null;
  // The field is smooth (its narrowest part spans dozens of cells), so it is
  // worked out every STEP cells and filled in between.
  const columns = Math.ceil((right - left) / STEP) + 1;
  const rows = Math.ceil((bottom - top) / STEP) + 1;
  const gx = new Float32Array(columns * rows);
  const gy = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = left + i * STEP;
      const y = top + j * STEP;
      const d = displacementAt(plan, { x: (x + 0.5) / kx, y: (y + 0.5) / ky });
      gx[j * columns + i] = d.x * kx;
      gy[j * columns + i] = d.y * ky;
    }
  }
  for (let y = top; y <= bottom; y++) {
    const fy = (y - top) / STEP;
    const j0 = Math.min(rows - 1, Math.floor(fy));
    const j1 = Math.min(rows - 1, j0 + 1);
    const v = fy - j0;
    for (let x = left; x <= right; x++) {
      const fx = (x - left) / STEP;
      const i0 = Math.min(columns - 1, Math.floor(fx));
      const i1 = Math.min(columns - 1, i0 + 1);
      const u = fx - i0;
      const mix = (g: Float32Array) =>
        (g[j0 * columns + i0] * (1 - u) + g[j0 * columns + i1] * u) * (1 - v) +
        (g[j1 * columns + i0] * (1 - u) + g[j1 * columns + i1] * u) * v;
      dx[y * size.width + x] = mix(gx);
      dy[y * size.width + x] = mix(gy);
    }
  }
  return { ...size, dx, dy, touched: [left, top, right, bottom] };
}

/** How far a face's parts move, each the most any of its points does, in % of the face's width. */
export type FaceChange = { outline: number; eyes: number; mouth: number };

/**
 * How far the settings move the face's outline, eyes and mouth, on an image
 * of `width` × `height`: what a change amounts to, for checks and for
 * telling an agent (a smile moves the mouth, not the outline).
 */
export function faceChange(
  points: readonly number[],
  shape: FaceShape,
  width: number,
  height: number,
): FaceChange {
  const none = { outline: 0, eyes: 0, mouth: 0 };
  const parts = faceParts(points, width, height);
  if (!parts || isPlainShape(shape)) return none;
  const plan = planOf(parts, shape);
  if (!plan) return none;
  const most = (part: readonly Vec[]) => {
    const moved = Math.max(
      ...part.map((p) => {
        const d = displacementAt(plan, p);
        return Math.hypot(d.x, d.y);
      }),
    );
    return Math.round((moved / (2 * plan.axes.a)) * 1000) / 10;
  };
  return {
    outline: most(parts.oval),
    eyes: most(parts.eyes.flat()),
    mouth: most(parts.lips),
  };
}
