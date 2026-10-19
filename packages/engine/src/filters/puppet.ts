import type { Stroke } from '../core/types';
import { fieldSize, type LiquifyField } from '../render/liquify';

/*
 * Photoshop's Puppet Warp: pins on the picture, some moved, the picture
 * bending with them as little as it can (Schaefer, McPhail and Warren's
 * moving least squares). Rigid keeps every part's shape, turning it only;
 * normal also lets parts grow or shrink; distort lets them shear. Each
 * pixel reads from where the pins, taken back, send it: a field like
 * liquify's, the same at any size. Pure.
 */

export type PuppetMode = 'rigid' | 'normal' | 'distort';

/** A pin: where it was put and where it is now, 0–1 of the picture. */
export type Pin = { from: [number, number]; to: [number, number] };

/** Pins kept as strokes: two points (from, to), or one for a pin that stays. */
export function pinsOf(strokes: readonly Stroke[]): Pin[] {
  return strokes.map(({ points }) => ({
    from: [points[0], points[1]],
    to: points.length >= 4 ? [points[2], points[3]] : [points[0], points[1]],
  }));
}

/**
 * Where `v` reads from, the pins taken back (from `p`, where they are, to
 * `q`, where they were), by moving least squares with weights 1/d^(2·reach).
 */
export function pinnedPoint(
  v: [number, number],
  p: [number, number][],
  q: [number, number][],
  mode: PuppetMode,
  reach = 1,
): [number, number] {
  let sw = 0;
  let px = 0;
  let py = 0;
  let qx = 0;
  let qy = 0;
  const w = new Float64Array(p.length);
  for (let i = 0; i < p.length; i++) {
    const d2 = (p[i][0] - v[0]) ** 2 + (p[i][1] - v[1]) ** 2;
    if (d2 < 1e-12) return [q[i][0], q[i][1]];
    w[i] = 1 / d2 ** reach;
    sw += w[i];
    px += w[i] * p[i][0];
    py += w[i] * p[i][1];
    qx += w[i] * q[i][0];
    qy += w[i] * q[i][1];
  }
  px /= sw;
  py /= sw;
  qx /= sw;
  qy /= sw;
  const dx = v[0] - px;
  const dy = v[1] - py;
  if (mode === 'distort') {
    // Affine: M = (Σ w p̂ᵀp̂)⁻¹ Σ w p̂ᵀq̂.
    let a = 0;
    let b = 0;
    let c = 0;
    let m00 = 0;
    let m01 = 0;
    let m10 = 0;
    let m11 = 0;
    for (let i = 0; i < p.length; i++) {
      const ax = p[i][0] - px;
      const ay = p[i][1] - py;
      const bx = q[i][0] - qx;
      const by = q[i][1] - qy;
      a += w[i] * ax * ax;
      b += w[i] * ax * ay;
      c += w[i] * ay * ay;
      m00 += w[i] * ax * bx;
      m01 += w[i] * ax * by;
      m10 += w[i] * ay * bx;
      m11 += w[i] * ay * by;
    }
    const det = a * c - b * b;
    if (Math.abs(det) > 1e-12) {
      const i00 = c / det;
      const i01 = -b / det;
      const i11 = a / det;
      const r00 = i00 * m00 + i01 * m10;
      const r01 = i00 * m01 + i01 * m11;
      const r10 = i01 * m00 + i11 * m10;
      const r11 = i01 * m01 + i11 * m11;
      return [dx * r00 + dy * r10 + qx, dx * r01 + dy * r11 + qy];
    }
  }
  // As complex numbers: T = Σ w conj(p̂) q̂, a turn (and for normal, a scale).
  let tr = 0;
  let ti = 0;
  let mu = 0;
  for (let i = 0; i < p.length; i++) {
    const ax = p[i][0] - px;
    const ay = p[i][1] - py;
    const bx = q[i][0] - qx;
    const by = q[i][1] - qy;
    tr += w[i] * (ax * bx + ay * by);
    ti += w[i] * (ax * by - ay * bx);
    mu += w[i] * (ax * ax + ay * ay);
  }
  const size = Math.hypot(tr, ti);
  if (size < 1e-12 || mu < 1e-12) return [dx + qx, dy + qy];
  const k = mode === 'rigid' ? 1 / size : 1 / mu;
  const cr = tr * k;
  const ci = ti * k;
  return [dx * cr - dy * ci + qx, dx * ci + dy * cr + qy];
}

/**
 * The field the pins make on a `width` × `height` picture: how far each
 * spot reads from, in the field's cells. Null when no pin moved.
 */
export function puppetField(
  pins: readonly Pin[],
  width: number,
  height: number,
  mode: PuppetMode,
  reach = 1,
): LiquifyField | null {
  if (!pins.some(({ from, to }) => from[0] !== to[0] || from[1] !== to[1])) {
    return null;
  }
  const field = fieldSize(width, height);
  const { width: fw, height: fh } = field;
  // In the picture's own proportions, so a turn stays a turn.
  const aspect = width / height;
  const p = pins.map(({ to }): [number, number] => [to[0] * aspect, to[1]]);
  const q = pins.map(({ from }): [number, number] => [
    from[0] * aspect,
    from[1],
  ]);
  const dx = new Float32Array(fw * fh);
  const dy = new Float32Array(fw * fh);
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const v: [number, number] = [((x + 0.5) / fw) * aspect, (y + 0.5) / fh];
      const [sx, sy] = pinnedPoint(v, p, q, mode, reach);
      dx[y * fw + x] = ((sx - v[0]) / aspect) * fw;
      dy[y * fw + x] = (sy - v[1]) * fh;
    }
  }
  return { width: fw, height: fh, dx, dy, touched: [0, 0, fw - 1, fh - 1] };
}
