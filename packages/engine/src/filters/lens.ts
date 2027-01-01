/*
 * Lightroom's Lens Corrections and Transform (Photoshop's Lens Correction
 * filter): lens distortion, chromatic aberration, vignetting and fringes,
 * then the perspective, turn, aspect, scale and offset, and Upright's
 * measured level and keystone under them. Each pixel of the result says
 * where in the picture to read (an inverse map); outside the picture is
 * see-through unless the crop is constrained. Coordinates are shares of
 * the half diagonal, so previews match. Pure, on premultiplied planes.
 */

import {
  type LensProfile,
  lensOn,
  profileFringes,
  profileLift,
  profilePlace,
} from '../core/lens-profile';
import { type Planes, sampleInto } from './planes';
import {
  type ProjectionKeeps,
  projectionBack,
  projectionPlan,
} from './projection';

export type Upright = 'off' | 'auto' | 'level' | 'vertical' | 'full' | 'guided';

export type LensSettings = {
  /** The lens's measured profile, undone first (nearest the sensor). */
  profile?: LensProfile | null;
  /** 0–200 %: how much of its distortion and vignetting is undone. */
  profileDistortion?: number;
  profileVignetting?: number;
  /** −100–100: above 0 pulls a barrel back in, below 0 a pincushion out. */
  distortion: number;
  /** −100–100: the red and the blue channel scaled against the green. */
  fringeRed: number;
  fringeBlue: number;
  /** −100–100: above 0 lightens the corners a lens darkened. */
  vignette: number;
  /** 0–100: where from the middle the vignette starts. */
  midpoint: number;
  /** −100–100: below 0 widens the top (lines that lean back stand up). */
  vertical: number;
  /** −100–100: above 0 widens the right. */
  horizontal: number;
  /** 0–100: how much of what a wide lens stretches near the edges is taken back. */
  projection?: number;
  /** What stays as it is meanwhile: `lines` when left out. */
  projectionKeeps?: ProjectionKeeps;
  /** Degrees, the picture turned clockwise. */
  rotate: number;
  /** −100–100: above 0 wider, below 0 taller. */
  aspect: number;
  /** 50–150 %. */
  scale: number;
  /** −100–100 % of half the width and half the height. */
  offsetX: number;
  offsetY: number;
  /** Upright's level and keystone, measured from the picture's lines. */
  upright: Upright;
  /** Zoom in just enough that no see-through edge shows. */
  constrain: boolean;
};

export const NO_LENS: LensSettings = {
  distortion: 0,
  fringeRed: 0,
  fringeBlue: 0,
  vignette: 0,
  midpoint: 50,
  vertical: 0,
  horizontal: 0,
  rotate: 0,
  aspect: 0,
  scale: 100,
  offsetX: 0,
  offsetY: 0,
  upright: 'off',
  constrain: false,
};

/** What a slider at 100 does to the keystone's projective term. */
export const KEYSTONE = 0.6;
/** A distortion of 100 moves the corners by a quarter of the radius. */
const BARREL = 0.25;
/** A fringe of 100 scales a channel by half a percent. */
const FRINGE = 0.005;

export type Measured = {
  /** Degrees the picture is turned clockwise (its horizon's tilt). */
  tilt: number;
  /** The projective terms that would make its lines upright. */
  vertical: number;
  horizontal: number;
};

/**
 * Upright's reading of the picture: the edges near vertical and near
 * horizontal, from gradients on a grid at most 512 across. Their mean
 * tilt is the turn; how vertical edges' tilt grows across the picture
 * (and horizontal edges' slope down it) is the keystone.
 */
export function measureLines(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Measured {
  return measureLinesOf(
    (x, y) => {
      const i = (y * width + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    },
    width,
    height,
  );
}

/** How far apart `measureLines` reads a `width` × `height` picture: it reads only pixels whose x and y are its multiples. */
export const measureStep = (width: number, height: number) =>
  Math.max(1, Math.ceil(Math.max(width, height) / 512));

/** `measureLines` given each pixel's luma (of its 8-bit levels), read only at multiples of `measureStep`. */
export function measureLinesOf(
  lumaAt: (x: number, y: number) => number,
  width: number,
  height: number,
): Measured {
  const step = measureStep(width, height);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = Math.hypot(width, height) / 2;
  const near = Math.tan((20 * Math.PI) / 180);
  // Turns as a weighted histogram (tenths of a degree, ±15°), and the
  // sums of a weighted line fit of tilt against place for each family.
  const bins = new Float64Array(301);
  const fit = () => ({ w: 0, x: 0, y: 0, xx: 0, xy: 0 });
  const verticals = fit();
  const horizontals = fit();
  const add = (
    sums: ReturnType<typeof fit>,
    x: number,
    y: number,
    w: number,
  ) => {
    sums.w += w;
    sums.x += w * x;
    sums.y += w * y;
    sums.xx += w * x * x;
    sums.xy += w * x * y;
  };
  for (let y = step; y < height - step; y += step) {
    for (let x = step; x < width - step; x += step) {
      // Sobel, so a stair-stepped edge reads as the line it is.
      const l = (dx: number, dy: number) =>
        lumaAt(x + dx * step, y + dy * step);
      const gx =
        (l(1, -1) +
          2 * l(1, 0) +
          l(1, 1) -
          l(-1, -1) -
          2 * l(-1, 0) -
          l(-1, 1)) /
        4;
      const gy =
        (l(-1, 1) +
          2 * l(0, 1) +
          l(1, 1) -
          l(-1, -1) -
          2 * l(0, -1) -
          l(1, -1)) /
        4;
      const strength = Math.hypot(gx, gy);
      if (strength < 24) continue;
      const u = (x - cx) / radius;
      const v = (y - cy) / radius;
      let turn: number;
      if (Math.abs(gy) < near * Math.abs(gx)) {
        // A near-vertical edge: how far it leans, dx/dy.
        const lean = -gy / gx;
        add(verticals, u, lean, strength);
        turn = -Math.atan(lean);
      } else if (Math.abs(gx) < near * Math.abs(gy)) {
        // A near-horizontal edge: its slope, dy/dx.
        const slope = -gx / gy;
        add(horizontals, v, slope, strength);
        turn = Math.atan(slope);
      } else continue;
      const bin = Math.round((turn * 180) / Math.PI / 0.1) + 150;
      if (bin >= 0 && bin < bins.length) bins[bin] += strength;
    }
  }
  // The strongest turn, the histogram smoothed over half a degree.
  let best = 150;
  let most = 0;
  for (let b = 0; b < bins.length; b++) {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += bins[b + k] ?? 0;
    if (sum > most) {
      most = sum;
      best = b;
    }
  }
  const tilt = most > 0 ? (best - 150) * 0.1 : 0;
  // A keystone leans each vertical edge by −k·u (and each horizontal one
  // slopes by −k·v): the fit's slope is −k.
  const slopeOf = (s: ReturnType<typeof fit>) => {
    const spread = s.w * s.xx - s.x * s.x;
    return s.w > 0 && spread > 1e-9 * s.w * s.w
      ? (s.w * s.xy - s.x * s.y) / spread
      : 0;
  };
  const clamp = (k: number) => Math.max(-0.5, Math.min(0.5, k));
  return {
    tilt,
    vertical: clamp(-slopeOf(verticals)),
    horizontal: clamp(-slopeOf(horizontals)),
  };
}

/** Lines the guides can be: at most Lightroom's four. */
const MOST_GUIDES = 4;

/**
 * Lightroom's Guided Upright: the turn and keystones that make each guide
 * (a line drawn along what should stand straight or lie level, two
 * points in 0–1 of the picture) vertical when it is steeper than 45°,
 * horizontal otherwise. Fitted by least squares (Levenberg–Marquardt,
 * held lightly to no change, so one guide only turns and two verticals
 * leave the horizontal keystone alone). The guides are on the picture as
 * the lens drew it: freed of its `distortion` first. Null with none.
 */
export function guidedUpright(
  guides: readonly (readonly [number, number, number, number])[],
  width: number,
  height: number,
  distortion = 0,
): Measured | null {
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = Math.hypot(width, height) / 2;
  const barrel = (distortion / 100) * BARREL;
  // The point the barrel took to (x, y): p with p·(1 − b|p|²) = (x, y).
  const unbent = (x: number, y: number): [number, number] => {
    let px = x;
    let py = y;
    for (let i = 0; i < 8; i++) {
      const k = 1 - barrel * (px * px + py * py);
      px = x / k;
      py = y / k;
    }
    return [px, py];
  };
  const lines = guides
    .slice(0, MOST_GUIDES)
    .map(([x1, y1, x2, y2]) => {
      const a = unbent((x1 * width - cx) / radius, (y1 * height - cy) / radius);
      const b = unbent((x2 * width - cx) / radius, (y2 * height - cy) / radius);
      return {
        a,
        b,
        upright: Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]),
      };
    })
    .filter(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-4);
  if (!lines.length) return null;
  // Where a point of the picture lands for a turn and keystones (the
  // inverse of `inverseOf`'s, without zoom, aspect or offset).
  const land = ([x, y]: [number, number], [t, kv, kh]: number[]) => {
    const d = 1 - kv * y - kh * x;
    const rx = x / d;
    const ry = y / d;
    return [
      rx * Math.cos(t) - ry * Math.sin(t),
      rx * Math.sin(t) + ry * Math.cos(t),
    ];
  };
  const residuals = (p: number[]) =>
    lines.map(({ a, b, upright }) => {
      const [u1, v1] = land(a, p);
      const [u2, v2] = land(b, p);
      const length = Math.hypot(u2 - u1, v2 - v1) || 1;
      return upright ? (u2 - u1) / length : (v2 - v1) / length;
    });
  const p = fitTurn(residuals);
  const clamp = (k: number) => Math.max(-0.5, Math.min(0.5, k));
  // `tilt` is the picture's turn; Upright turns back by it.
  return {
    tilt: -(p[0] * 180) / Math.PI,
    vertical: clamp(p[1]),
    horizontal: clamp(p[2]),
  };
}

/**
 * The turn (radians) and the vertical and horizontal keystone that bring
 * `residuals` nearest to nothing: least squares (Levenberg–Marquardt), held
 * lightly to no change.
 */
export function fitTurn(residuals: (p: number[]) => number[]): number[] {
  const HOLD = 1e-4;
  const cost = (p: number[]) =>
    residuals(p).reduce((sum, r) => sum + r * r, 0) +
    HOLD * p.reduce((sum, q) => sum + q * q, 0);
  let p = [0, 0, 0];
  let damping = 1e-3;
  for (let round = 0; round < 60; round++) {
    const r = residuals(p);
    // The Jacobian by small steps.
    const jacobian = r.map(() => [0, 0, 0]);
    for (let j = 0; j < 3; j++) {
      const step = p.slice();
      step[j] += 1e-6;
      const moved = residuals(step);
      for (let i = 0; i < r.length; i++)
        jacobian[i][j] = (moved[i] - r[i]) / 1e-6;
    }
    // (JᵀJ + (hold + damping)·I) δ = −(Jᵀr + hold·p)
    const m = [0, 1, 2].map((row) =>
      [0, 1, 2].map(
        (col) =>
          jacobian.reduce((sum, line) => sum + line[row] * line[col], 0) +
          (row === col ? HOLD + damping : 0),
      ),
    );
    const g = [0, 1, 2].map(
      (row) =>
        -(
          jacobian.reduce((sum, line, i) => sum + line[row] * r[i], 0) +
          HOLD * p[row]
        ),
    );
    const delta = solve3(m, g);
    if (!delta) break;
    const next = p.map((q, j) => q + delta[j]);
    if (cost(next) < cost(p)) {
      p = next;
      damping = Math.max(1e-9, damping / 3);
      if (Math.hypot(...delta) < 1e-9) break;
    } else damping *= 4;
  }
  return p;
}

/** `m` x = `g` for three unknowns (Cramer's rule); null when singular. */
function solve3(m: number[][], g: number[]): number[] | null {
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const whole = det(m);
  if (Math.abs(whole) < 1e-18) return null;
  return [0, 1, 2].map(
    (j) =>
      det(m.map((row, i) => row.map((v, k) => (k === j ? g[i] : v)))) / whole,
  );
}

/** The keystone and turn Upright puts under the sliders. */
function uprightOf(upright: Upright, measured: Measured | null) {
  if (!measured || upright === 'off') return { turn: 0, kv: 0, kh: 0 };
  const turn = -measured.tilt;
  switch (upright) {
    case 'level':
      return { turn, kv: 0, kh: 0 };
    case 'vertical':
      return { turn, kv: measured.vertical, kh: 0 };
    case 'full':
    case 'guided':
      return { turn, kv: measured.vertical, kh: measured.horizontal };
    default:
      // Auto: level, and most of the keystone, as a balanced look.
      return {
        turn,
        kv: measured.vertical * 0.7,
        kh: measured.horizontal * 0.7,
      };
  }
}

/**
 * Everything `lensCorrect` works from, for a `width` × `height` picture:
 * where its middle is and its half diagonal (`radius`, pixels), the half
 * width and height in half diagonals (`half`), the zoom (the constrained
 * one when asked), and each step of the way back from a result's point
 * to the picture's (`inverse`, below) and of the light and fringes. Pure.
 */
export type LensPlan = ReturnType<typeof lensPlan>;

export function lensPlan(
  width: number,
  height: number,
  settings: LensSettings,
  measured: Measured | null = null,
) {
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = Math.hypot(width, height) / 2;
  const half = { x: width / 2 / radius, y: height / 2 / radius };
  const auto = uprightOf(settings.upright, measured);
  const turn = ((settings.rotate + auto.turn) * Math.PI) / 180;
  const numbers = {
    kv: (settings.vertical / 100) * KEYSTONE + auto.kv,
    kh: (settings.horizontal / 100) * KEYSTONE + auto.kh,
    cos: Math.cos(-turn),
    sin: Math.sin(-turn),
    stretch: 1.5 ** (settings.aspect / 100),
    offX: (settings.offsetX / 100) * half.x,
    offY: (settings.offsetY / 100) * half.y,
    barrel: (settings.distortion / 100) * BARREL,
    profile: lensOn(settings.profile),
    bend: (settings.profileDistortion ?? 100) / 100,
    wide: projectionPlan(
      settings.projection ?? 0,
      settings.projectionKeeps ?? 'lines',
      half,
    ),
  };
  let zoom = settings.scale / 100;
  if (settings.constrain) {
    // The least zoom that keeps the result's border inside the picture.
    const border: [number, number][] = [];
    for (let t = 0; t <= 8; t++) {
      const s = -1 + t / 4;
      border.push([s * half.x, -half.y], [s * half.x, half.y]);
      border.push([-half.x, s * half.y], [half.x, s * half.y]);
    }
    const fits = (z: number) =>
      border.every(([u, v]) =>
        insideLens(half, lensInverse({ ...numbers, zoom: z }, u, v)),
      );
    if (!fits(zoom)) {
      let low = zoom;
      let high = zoom * 4;
      if (fits(high)) {
        for (let i = 0; i < 24; i++) {
          const mid = (low + high) / 2;
          if (fits(mid)) high = mid;
          else low = mid;
        }
        zoom = high;
      }
    }
  }
  const red = 1 + (settings.fringeRed / 100) * FRINGE;
  const blue = 1 + (settings.fringeBlue / 100) * FRINGE;
  return {
    cx,
    cy,
    radius,
    half,
    ...numbers,
    zoom,
    red,
    blue,
    fringes: red !== 1 || blue !== 1 || !!numbers.profile,
    shade: (settings.profileVignetting ?? 100) / 100,
    lift: settings.vignette / 100,
    start: (Math.max(0, Math.min(100, settings.midpoint)) / 100) * 0.9,
  };
}

type Laid = Pick<LensPlan, 'stretch' | 'offX' | 'offY' | 'wide' | 'zoom'>;
type Taken = Pick<
  LensPlan,
  'kv' | 'kh' | 'cos' | 'sin' | 'barrel' | 'profile' | 'bend'
>;

/** From a result's point, in half-diagonal units, to the picture's. */
export const lensInverse = (
  plan: Laid & Taken,
  u: number,
  v: number,
): [number, number] => taken(plan, ...laid(plan, u, v));

/**
 * From a result's point to one of the picture turned and stood up: how it
 * was laid, sized, moved and freed of its edges' stretch undone. But for
 * round faces, across says nothing of down, nor down of across.
 */
const laid = (plan: Laid, u: number, v: number): [number, number] =>
  projectionBack(
    plan.wide,
    (u - plan.offX) / plan.zoom / plan.stretch,
    ((v - plan.offY) / plan.zoom) * plan.stretch,
  );

/** From there to the picture as the lens took it. */
function taken(plan: Taken, x: number, y: number): [number, number] {
  const { cos, sin, profile, bend } = plan;
  const rx = x * cos - y * sin;
  const ry = x * sin + y * cos;
  const w = 1 + plan.kv * ry + plan.kh * rx;
  x = rx / w;
  y = ry / w;
  const k = 1 - plan.barrel * (x * x + y * y);
  x *= k;
  y *= k;
  // The profile's distortion last: it is what the lens did first.
  if (profile && bend !== 0) {
    return profilePlace(profile, x, y, bend);
  }
  return [x, y];
}

/** Whether a point (half diagonals) is on the picture. */
const insideLens = (half: { x: number; y: number }, [x, y]: [number, number]) =>
  Math.abs(x) <= half.x + 1e-6 && Math.abs(y) <= half.y + 1e-6;

export function lensCorrect(
  planes: Planes,
  settings: LensSettings,
  measured: Measured | null = null,
): Planes {
  const { width, height } = planes;
  const plan = lensPlan(width, height, settings, measured);
  const { cx, cy, radius, half, red, blue, profile, fringes } = plan;
  const { shade, lift, start } = plan;
  // The lens's own middle: what it did is counted from there.
  const [mx, my] = profile?.middle ?? [0, 0];
  const out = new Float32Array(planes.data.length);
  const pixel = new Float32Array(4);
  const across = Float64Array.from(
    { length: width },
    (_, x) => laid(plan, (x - cx) / radius, 0)[0],
  );
  for (let y = 0; y < height; y++) {
    const v = (y - cy) / radius;
    const down = laid(plan, 0, v)[1];
    for (let x = 0; x < width; x++) {
      const [sx, sy] = plan.wide.round
        ? lensInverse(plan, (x - cx) / radius, v)
        : taken(plan, across[x], down);
      if (!insideLens(half, [sx, sy])) continue;
      const o = (y * width + x) * 4;
      sampleInto(planes, cx + sx * radius, cy + sy * radius, out, o);
      if (fringes) {
        // The lens's own fringes, then the sliders'.
        const own = profile
          ? profileFringes(profile, Math.hypot(sx - mx, sy - my))
          : { red: 1, blue: 1 };
        sampleInto(
          planes,
          cx + (mx + (sx - mx) * own.red) * red * radius,
          cy + (my + (sy - my) * own.red) * red * radius,
          pixel,
          0,
        );
        out[o] = pixel[0];
        sampleInto(
          planes,
          cx + (mx + (sx - mx) * own.blue) * blue * radius,
          cy + (my + (sy - my) * own.blue) * blue * radius,
          pixel,
          0,
        );
        out[o + 2] = pixel[2];
      }
      if (profile && shade !== 0) {
        const gain = profileLift(profile, Math.hypot(sx - mx, sy - my), shade);
        out[o] *= gain;
        out[o + 1] *= gain;
        out[o + 2] *= gain;
      }
      if (lift !== 0) {
        const r = Math.hypot(sx, sy);
        const t = Math.max(0, Math.min(1, (r - start) / (1 - start)));
        const gain = 2 ** (lift * t * t * (3 - 2 * t));
        out[o] *= gain;
        out[o + 1] *= gain;
        out[o + 2] *= gain;
      }
    }
  }
  return { width, height, data: out };
}

/**
 * Purple and green fringes cleared: a pixel whose hue is in the fringe's
 * range, beside a hard edge, loses its color by `purple` or `green`
 * (0–100). On bytes, or floats (0–255) unrounded; in place.
 */
export function defringe(
  data: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  purple: number,
  green: number,
): void {
  if (purple <= 0 && green <= 0) return;
  const luma = new Float32Array(width * height);
  for (let p = 0; p < luma.length; p++) {
    luma[p] =
      0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
  }
  /** 1 inside the range, easing out over 20° either side. */
  const within = (hue: number, from: number, to: number) => {
    const d = hue < from ? from - hue : hue > to ? hue - to : 0;
    return Math.max(0, 1 - d / 20);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max - min < 8) continue;
      // How hard the nearest edge is, 2 px round.
      let edge = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const q =
            Math.min(height - 1, Math.max(0, y + dy)) * width +
            Math.min(width - 1, Math.max(0, x + dx));
          edge = Math.max(edge, Math.abs(luma[q] - luma[p]));
        }
      }
      const near = Math.min(1, edge / 60);
      if (near === 0) continue;
      const d = max - min;
      let hue =
        max === r
          ? ((g - b) / d) * 60
          : max === g
            ? ((b - r) / d + 2) * 60
            : ((r - g) / d + 4) * 60;
      if (hue < 0) hue += 360;
      const k =
        near *
        Math.max(
          (purple / 100) * within(hue, 260, 320),
          (green / 100) * within(hue, 80, 160),
        );
      if (k <= 0) continue;
      const l = luma[p];
      data[i] = r + (l - r) * k;
      data[i + 1] = g + (l - g) * k;
      data[i + 2] = b + (l - b) * k;
    }
  }
}
