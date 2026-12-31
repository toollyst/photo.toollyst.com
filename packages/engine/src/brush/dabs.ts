import { rgbOfHex } from '../core/color/color-space';
import type { Brush, Stroke } from '../core/types';

/*
 * A stroke as the dabs a brush lays along it (Photoshop's brush engine):
 * the line smoothed and followed as a curve, a dab every `spacing` of the
 * tip's size, and each dab varied as the brush says: size, angle and
 * roundness (shape dynamics, pressure, a fade), how far it strays
 * (scattering), its color (color dynamics) and its paint (transfer).
 * Seeded, so a stroke lays the same dabs every time, at any size: lengths
 * are in % of the picture's shorter side. Pure.
 */

export type Dab = {
  x: number;
  y: number;
  /** Diameter, pixels. */
  size: number;
  /** Radians the tip is turned. */
  angle: number;
  /** Height over width, 0–1. */
  roundness: number;
  /** How much paint, 0–1. */
  alpha: number;
  color: [number, number, number];
  /** Flipped across, or up and down (a sampled tip shows it). */
  flipX?: boolean;
  flipY?: boolean;
};

/** A small seeded random. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hsbOf([r, g, b]: number[]): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [((h * 60 + 360) % 360) / 360, max ? d / max : 0, max / 255];
}

function rgbOfHsb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return v * 255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [f(5), f(3), f(1)];
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** How many points each way a line is evened out over. */
const evenedOver = (smoothing = 0) => Math.round((smoothing / 100) * 6);

/** The line, evened out over `smoothing` (a moving average of up to 6 points each way). */
function smoothed(points: number[], smoothing: number): number[] {
  const reach = evenedOver(smoothing);
  const count = points.length / 2;
  if (!reach || count < 3) return points;
  const out = [...points];
  for (let i = 1; i < count - 1; i++) {
    const r = Math.min(reach, i, count - 1 - i);
    let x = 0;
    let y = 0;
    for (let k = -r; k <= r; k++) {
      x += points[(i + k) * 2];
      y += points[(i + k) * 2 + 1];
    }
    out[i * 2] = x / (2 * r + 1);
    out[i * 2 + 1] = y / (2 * r + 1);
  }
  return out;
}

/**
 * The line as close points (≤ 1 px apart) through the given ones (a
 * Catmull–Rom curve, so a few points make a smooth arc), each with its
 * pressure, how a pen leans there, and the distance along the line.
 */
function traced(
  points: number[],
  pressure: number[] | undefined,
  tilt?: number[],
) {
  const count = points.length / 2;
  const xs: number[] = [points[0]];
  const ys: number[] = [points[1]];
  const ps: number[] = [pressure?.[0] ?? 1];
  const leans: [number, number][] = [[tilt?.[0] ?? 0, tilt?.[1] ?? 0]];
  /** Which of the close points each given one is. */
  const starts = [0];
  const at = (i: number) => {
    const k = Math.max(0, Math.min(count - 1, i));
    return [points[k * 2], points[k * 2 + 1]];
  };
  for (let i = 0; i < count - 1; i++) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const [x3, y3] = at(i + 2);
    const steps = Math.max(
      1,
      Math.min(2000, Math.ceil(Math.hypot(x2 - x1, y2 - y1))),
    );
    const p1 = pressure?.[i] ?? 1;
    const p2 = pressure?.[i + 1] ?? 1;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const curve = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      xs.push(curve(x0, x1, x2, x3));
      ys.push(curve(y0, y1, y2, y3));
      ps.push(p1 + (p2 - p1) * t);
      if (tilt) {
        const lean = (k: number) => tilt[k] + (tilt[k + 2] - tilt[k]) * t;
        leans.push([lean(i * 2), lean(i * 2 + 1)]);
      }
    }
    starts.push(xs.length - 1);
  }
  const along = [0];
  for (let k = 1; k < xs.length; k++) {
    along.push(along[k - 1] + Math.hypot(xs[k] - xs[k - 1], ys[k] - ys[k - 1]));
  }
  return { xs, ys, ps, leans, along, starts };
}

/** Pens that lean by less than this say nothing of which way. */
const UPRIGHT = 0.02;
/** The smallest a dab is, in pixels: none has no size. */
const LEAST = 0.001;
/** How much longer a tip is drawn out by a pen lying flat. */
const DRAWN_OUT = 3;

/** How far a stroke has grown, 0–1, `gone` along a taper of `long` pixels: fast at first, as a hand presses. */
const grown = (gone: number, long: number) => {
  const t = clamp01(gone / long);
  return t * (2 - t);
};

/** A color made purer (`amount` toward 1) or greyer (toward −1), its brightness kept. */
function purer(rgb: number[], amount: number): number[] {
  const [h, s, v] = hsbOf(rgb);
  const saturation =
    amount > 0 ? s + (1 - s) * amount : s * (1 + Math.max(-1, amount));
  return rgbOfHsb(h, clamp01(saturation), v);
}

/** The dabs `stroke` lays on a `width` × `height` picture; `seed` varies its randomness. */
export const strokeDabs = (
  stroke: Stroke,
  width: number,
  height: number,
  seed = 1,
): Dab[] => dabsSoFar(stroke, width, height, seed).dabs;

/**
 * The dabs of a stroke still being drawn: `settled` of them, from its
 * start, are where they are however it goes on.
 */
export function dabsSoFar(
  stroke: Stroke,
  width: number,
  height: number,
  seed = 1,
): { dabs: Dab[]; settled: number } {
  const brush: Brush = stroke.brush ?? {};
  const random = seeded(seed * 7919 + 17);
  const side = Math.min(width, height);
  const base = Math.max(0.5, (stroke.size / 100) * side);
  const px: number[] = [];
  for (let k = 0; k + 1 < stroke.points.length; k += 2) {
    px.push(stroke.points[k] * width, stroke.points[k + 1] * height);
  }
  const line = traced(
    smoothed(px, brush.smoothing ?? 0),
    stroke.pressure,
    brush.tilt ? stroke.tilt : undefined,
  );
  const total = line.along[line.along.length - 1];

  const spacing = (brush.spacing ?? 25) / 100;
  const minSize = (brush.minSize ?? 0) / 100;
  const color = rgbOfHex(stroke.color ?? '#000000');
  const second = brush.secondColor ? rgbOfHex(brush.secondColor) : color;
  const flow = (brush.flow ?? 100) / 100;
  const roundness = (brush.roundness ?? 100) / 100;
  const angle = ((brush.angle ?? 0) * Math.PI) / 180;
  const count = brush.count ?? 1;
  const jitter = (amount: number | undefined) =>
    amount ? (amount / 100) * random() : 0;
  const swing = (amount: number | undefined) =>
    amount ? (amount / 100) * (random() * 2 - 1) : 0;

  // A curve between two points bends by the ones on each side of them.
  const [taperIn, taperOut] = [brush.taperIn ?? 0, brush.taperOut ?? 0].map(
    (long) => (long / 100) * base,
  );
  // Where the stroke thins out isn't known until it ends.
  const firm = Math.min(
    line.along[line.starts[px.length / 2 - 3 - evenedOver(brush.smoothing)]] ??
      -1,
    taperOut ? total - taperOut : total,
  );
  const dabs: Dab[] = [];
  let settled = 0;
  let k = 0;
  let index = 0;
  let distance = 0;
  for (;;) {
    while (k < line.along.length - 1 && line.along[k + 1] < distance) k++;
    const span = line.along[k + 1] - line.along[k] || 1;
    const t = k < line.along.length - 1 ? (distance - line.along[k]) / span : 0;
    const next = Math.min(line.xs.length - 1, k + 1);
    const x = line.xs[k] + (line.xs[next] - line.xs[k]) * t;
    const y = line.ys[k] + (line.ys[next] - line.ys[k]) * t;
    const pressure = line.ps[k] + (line.ps[next] - line.ps[k]) * t;
    const heading = Math.atan2(
      line.ys[next] - line.ys[k],
      line.xs[next] - line.xs[k],
    );
    // How big the tip is here, before jitter: pressure and the fade.
    let scale = 1;
    if (brush.pressureSize) scale *= minSize + (1 - minSize) * pressure;
    if (brush.fade) scale *= Math.max(minSize, 1 - index / brush.fade);
    if (taperIn) scale *= Math.max(minSize, grown(distance, taperIn));
    if (taperOut) scale *= Math.max(minSize, grown(total - distance, taperOut));
    // A leaning pen draws the tip out along the way it leans.
    const leaning = line.leans[line.leans.length > 1 ? k : 0];
    const lean = Math.min(1, Math.hypot(leaning[0], leaning[1]));
    const leans = lean > UPRIGHT;
    const out = leans ? 1 + (DRAWN_OUT * lean * (brush.tilt ?? 0)) / 100 : 1;
    for (let c = 0; c < count; c++) {
      const size =
        base * out * Math.max(minSize, scale * (1 - jitter(brush.sizeJitter)));
      // Scattered across the line, and along it with Both Axes.
      const strayed = swing(brush.scatter) * size;
      const ahead = brush.scatterBoth ? swing(brush.scatter) * size : 0;
      const turn =
        angle +
        (leans ? Math.atan2(leaning[1], leaning[0]) : 0) +
        (brush.follow ? heading : 0) +
        swing(brush.angleJitter) * Math.PI;
      // Color: toward the second color, then hue, saturation, brightness.
      let rgb: number[] = color;
      if (brush.colorJitter) {
        const mix = jitter(brush.colorJitter);
        rgb = color.map((v, n) => v + (second[n] - v) * mix);
      }
      if (brush.hueJitter || brush.saturationJitter || brush.brightnessJitter) {
        const [h, s, v] = hsbOf(rgb);
        rgb = rgbOfHsb(
          (h + swing(brush.hueJitter) / 2 + 1) % 1,
          clamp01(s * (1 - jitter(brush.saturationJitter))),
          clamp01(v * (1 - jitter(brush.brightnessJitter))),
        );
      }
      if (brush.purity) rgb = purer(rgb, brush.purity / 100);
      let alpha = flow * (1 - jitter(brush.flowJitter));
      alpha *= 1 - jitter(brush.opacityJitter);
      if (brush.pressureOpacity) alpha *= pressure;
      // Thinned to less than a pixel, it is fainter instead.
      if (size < Math.min(1, base)) alpha *= size;
      dabs.push({
        x: x - Math.sin(heading) * strayed + Math.cos(heading) * ahead,
        y: y + Math.cos(heading) * strayed + Math.sin(heading) * ahead,
        size: Math.max(LEAST, size),
        angle: turn,
        roundness: clamp01(
          Math.max(
            0.01,
            (roundness * (1 - jitter(brush.roundnessJitter))) / out,
          ),
        ),
        alpha: clamp01(alpha),
        color: [rgb[0], rgb[1], rgb[2]],
        ...(!!brush.flipX !== (!!brush.flipXJitter && random() < 0.5)
          ? { flipX: true }
          : {}),
        ...(!!brush.flipY !== (!!brush.flipYJitter && random() < 0.5)
          ? { flipY: true }
          : {}),
      });
    }
    index++;
    if (distance <= firm) settled = dabs.length;
    if (distance >= total) break;
    // The last dab lands on the line's end.
    distance = Math.min(
      total,
      distance + Math.max(0.5, spacing * base * scale),
    );
  }
  return { dabs, settled };
}
