import {
  type DistortMethod,
  type DistortSettings,
  twiceCenter,
} from '../../filters/distort';
import {
  FIXED_LIMBS,
  fixedLimbs,
  WGSL_PHASE,
} from '../../render/gpu/math/phase';
import { WGSL_TRIG } from '../../render/gpu/math/trig';
import { type MapPass, remappedByPass } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { distort } from './spec';

/*
 * Worker only. The Distort filters on the GPU (`render.ts`): the inverse
 * map `filters/distort.ts` gives, worked out here for each pixel rather
 * than on the CPU and sent up, the picture read through it in floats, the
 * edges held. Where a pixel reads is worked out as closely as the CPU's
 * doubles place it: sines and arctangents from `trig.ts`, a wave's phase
 * in whole numbers (`phase.ts`), and whether a pixel is inside the
 * ellipse, and how far from its rim, from whole numbers too, so the
 * pixels at the rim (where a spherize's slope is steepest) fall the same
 * side and read the same place.
 */

const METHODS: Record<DistortMethod, number> = {
  spherize: 0,
  pinch: 1,
  twirl: 2,
  wave: 3,
  ripple: 4,
  zigzag: 5,
  polar: 6,
  rectangular: 7,
};

/**
 * The shader's numbers for `settings` on a `width` × `height` picture: its
 * values and its table, the waves' phases in turns (n × k + c for a
 * pixel's row or column n, each k then c): sideways by row and its ripple,
 * then up and down by column and its ripple. Pure.
 */
export function distortPassInputs(
  width: number,
  height: number,
  settings: DistortSettings,
): { values: Record<string, number>; table: Float32Array } {
  const short = Math.min(width, height);
  const length = short / Math.max(0.5, settings.waves);
  const phases = [
    [1 / length, 0],
    [2.7 / length, 1.3 / (2 * Math.PI)],
    [1 / length, 0],
    [2.3 / length, 0.7 / (2 * Math.PI)],
  ];
  return {
    values: {
      width,
      height,
      method: METHODS[settings.method],
      amount: Math.max(-100, Math.min(100, settings.amount)) / 100,
      turn: settings.angle / 360,
      lift: (short * settings.height) / 100,
      ridges: Math.max(1, settings.waves),
      midX: twiceCenter(width, settings.centerX),
      midY: twiceCenter(height, settings.centerY),
    },
    table: Float32Array.from(
      phases.flatMap(([k, c]) => [...fixedLimbs(k), ...fixedLimbs(c)]),
    ),
  };
}

const DISTORT: MapPass = {
  name: 'distort',
  values: [
    'width',
    'height',
    'method',
    'amount',
    'turn',
    'lift',
    'ridges',
    'midX',
    'midY',
  ],
  table: true,
  code: /* wgsl */ `
${WGSL_TRIG}
${WGSL_PHASE}
// a × b as 64 bits, high then low.
fn wide_mul(a: u32, b: u32) -> vec2u {
  let al = a & 0xffffu;
  let ah = a >> 16u;
  let bl = b & 0xffffu;
  let bh = b >> 16u;
  let ll = al * bl;
  let lh = al * bh;
  let hl = ah * bl;
  let mid = (ll >> 16u) + (lh & 0xffffu) + (hl & 0xffffu);
  return vec2u(
    ah * bh + (lh >> 16u) + (hl >> 16u) + (mid >> 16u),
    (mid << 16u) | (ll & 0xffffu),
  );
}
fn wide_less(a: vec2u, b: vec2u) -> bool {
  return a.x < b.x || (a.x == b.x && a.y < b.y);
}
// a − b (a ≥ b) as a float.
fn wide_minus(a: vec2u, b: vec2u) -> f32 {
  let borrow = select(0u, 1u, a.y < b.y);
  return f32(a.x - b.x - borrow) * 4294967296.0 + f32(a.y - b.y);
}
fn wave_at(n: u32, at: u32) -> f32 {
  return sin_cos_turns(fixed_phase(n, at).fraction).x;
}
fn source_of() -> vec2f {
  let w = values.width;
  let h = values.height;
  let m = u32(values.method);
  let x = f32(here.x);
  let y = f32(here.y);
  let cx = (values.midX - 1.0) * 0.5;
  let cy = (values.midY - 1.0) * 0.5;
  if (m == 3u || m == 4u) {
    var dx = wave_at(here.y, 0u);
    var dy = wave_at(here.x, ${FIXED_LIMBS * 4}u);
    if (m == 4u) {
      dx += 0.4 * wave_at(here.y, ${FIXED_LIMBS * 2}u);
      dy += 0.4 * wave_at(here.x, ${FIXED_LIMBS * 6}u);
    }
    return vec2f(x + values.lift * dx, y + values.lift * dy);
  }
  if (m == 7u) {
    let turned = sin_cos_turns(x / max(w - 1.0, 1.0));
    let r = y / max(h - 1.0, 1.0);
    return vec2f(cx + turned.x * r * w * 0.5, cy - turned.y * r * h * 0.5);
  }
  // From the center in half pixels (2x + 1 − 2c), whole numbers.
  let iw = i32(w);
  let ih = i32(h);
  let ia = 2 * i32(here.x) + 1 - i32(values.midX);
  let ib = 2 * i32(here.y) + 1 - i32(values.midY);
  let a = f32(ia);
  let b = f32(ib);
  let nx = a / w;
  let ny = b / h;
  let r = sqrt(nx * nx + ny * ny);
  if (m == 6u) {
    // atan2(nx, −ny), both scaled by w h; the middle, (+0, −0), is π.
    var angle = precise_atan2(f32(ia * ih), -f32(ib * iw));
    if (ia == 0 && ib == 0) { angle = 2.0 * HALF_PI; }
    var t = angle / TAU;
    if (t < 0.0) { t += 1.0; }
    return vec2f(t * (w - 1.0), r * (h - 1.0));
  }
  // Inside the ellipse: a² h² < w² (h² − b²), and 1 − r² from the same.
  let ua = u32(abs(ia));
  let ub = u32(abs(ib));
  let uw = u32(iw);
  let uh = u32(ih);
  // Off the middle a pixel can be past the radius on one side alone:
  // outside, before the sums below run under zero.
  if (ua >= uw || ub >= uh) { return vec2f(-1e30, 0.0); }
  let outer = wide_mul(ua * ua, uh * uh);
  let inner = wide_mul(uw * uw, (uh - ub) * (uh + ub));
  if (!wide_less(outer, inner)) { return vec2f(-1e30, 0.0); }
  if (m == 2u) {
    let turned = sin_cos_turns(values.turn * (1.0 - r) * (1.0 - r));
    return vec2f(
      cx + (nx * turned.y - ny * turned.x) * w * 0.5,
      cy + (nx * turned.x + ny * turned.y) * h * 0.5,
    );
  }
  if (ia == 0 && ib == 0) { return vec2f(-1e30, 0.0); }
  let amount = values.amount;
  var k = 1.0;
  if (m == 0u) {
    if (amount >= 0.0) {
      let s = sqrt(wide_minus(inner, outer) / (w * w) / (h * h));
      k = 1.0 + (precise_atan2(r, s) / (r * HALF_PI) - 1.0) * amount;
    } else {
      k = 1.0 + (sin_cos_turns(r * 0.25).x / r - 1.0) * -amount;
    }
  } else if (m == 1u) {
    k = pow(r, -amount * 0.6);
  } else {
    let wave = sin_cos_turns(values.ridges * r).x;
    k = clamp(r + amount * 0.08 * wave * (1.0 - r), 0.0, 0.999) / r;
  }
  return vec2f(cx + a * 0.5 * k, cy + b * 0.5 * k);
}
`,
};

export const gpuDistort: GpuRenderer<typeof distort.props> = (
  input,
  props,
  { device },
) => {
  const { values, table } = distortPassInputs(input.width, input.height, {
    method: props.method as DistortMethod,
    amount: props.amount,
    angle: props.angle,
    waves: props.waves,
    height: props.height,
    centerX: props.centerX,
    centerY: props.centerY,
  });
  return remappedByPass(device, input, DISTORT, values, 'hold', { table });
};
