/*
 * Moving least squares (Schaefer, McPhail and Warren): points `p` going to
 * `q`, any other point going where they take it as little bent as can be.
 * Rigid keeps every part's shape, turning it only; normal also lets parts
 * grow or shrink; distort lets them shear. Photoshop's Puppet Warp reads
 * pixels through it taken back; Illustrator's moves vector points through
 * it. Pure.
 */

export type PuppetMode = 'rigid' | 'normal' | 'distort';

/** The weights of a point's pins, written over by the next. */
let weights = new Float64Array(64);

/**
 * Where `v` goes as points `p` go to `q`, by moving least squares with
 * weights 1/d^(2·reach). (Taken back, `p` where pins are and `q` where they
 * were: where a pixel reads from.)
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
  if (weights.length < p.length) weights = new Float64Array(p.length * 2);
  const w = weights;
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
