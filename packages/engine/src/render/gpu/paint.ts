import type { GradientField } from '../../core/gradient-field';
import { type GradientStop, paintStopValues } from '../../core/paint-geometry';
import type { GradientPlane } from '../../core/vector-gradient';
import { type GatherPass, runGatherPass } from './gather';
import type { Picture } from './picture';
import { WGSL_PAINT_AT } from './style-masks';

/*
 * Worker only. Paints worked out where each pixel is, in floats: a
 * gradient over a field (`core/gradient-field.ts`) and a tile repeated,
 * turned and scaled (a canvas pattern). The gradient and pattern fill
 * layers and the layer style's overlays and strokes paint with them.
 */

/** The field shapes, as the pass numbers them. */
const SHAPES: readonly GradientField['shape'][] = [
  'linear',
  'radial',
  'reflected',
  'angle',
  'diamond',
];

/**
 * A gradient over the picture, sampled at pixel centers as `fieldAt` places
 * them (`shape`: 0 linear, 1 radial, 2 reflected, 3 angle, 4 diamond): its
 * colors from `count` stops in `table`, or a noise gradient's 256 (`ramp`),
 * read between them.
 */
const GRADIENT: GatherPass = {
  name: 'gradient',
  inputs: 0,
  values: [
    'shape',
    'cx',
    'cy',
    'cos',
    'sin',
    'direction',
    'length',
    'reverse',
    'count',
    'ramp',
  ],
  table: true,
  code: /* wgsl */ `
${WGSL_PAINT_AT}
const TWO_PI = 6.283185307179586;
fn along(x: f32, y: f32) -> f32 {
  let dx = x - values.cx;
  let dy = y - values.cy;
  let shape = u32(values.shape);
  if (shape == 3u) {
    // At the center, 0 as Math.atan2 gives; WGSL leaves atan2(0, 0) undefined.
    let turn = select(atan2(dy, dx), 0.0, dx == 0.0 && dy == 0.0) - values.direction;
    return ((turn % TWO_PI) + TWO_PI) % TWO_PI / TWO_PI;
  }
  let on = dx * values.cos + dy * values.sin;
  let length = max(1e-6, values.length);
  if (shape == 1u) { return min(1.0, sqrt(dx * dx + dy * dy) / length); }
  if (shape == 0u) { return clamp((on / length + 1.0) / 2.0, 0.0, 1.0); }
  if (shape == 2u) { return min(1.0, abs(on) / length); }
  let across = -dx * values.sin + dy * values.cos;
  return min(1.0, (abs(on) + abs(across)) / length);
}
fn pixel(p: vec2i) -> vec4f {
  var t = along(f32(p.x) + 0.5, f32(p.y) + 0.5);
  if (values.reverse > 0.5) { t = 1.0 - t; }
  if (values.ramp < 0.5) { return paint_at(t, 0u, u32(values.count)); }
  let at = t * 255.0;
  let i = u32(min(254.0, floor(at)));
  let f = at - f32(i);
  let a = vec4f(table[i * 4u], table[i * 4u + 1u], table[i * 4u + 2u], table[i * 4u + 3u]);
  let j = i + 1u;
  let b = vec4f(table[j * 4u], table[j * 4u + 1u], table[j * 4u + 2u], table[j * 4u + 3u]);
  return a + (b - a) * f;
}
`,
};

/** A gradient's colors: its stops, or a noise gradient's 256 straight RGBA colors. */
export type GradientColors =
  | { stops: readonly GradientStop[] }
  | { ramp: Uint8ClampedArray };

/**
 * A new `width` × `height` picture of a gradient over `field`, straight
 * RGBA: each pixel center's place along it (`fieldAt`), its color mixed
 * straight between the stops either side (as a canvas mixes them), or
 * between the noise ramp's colors. `reverse` runs it end to start.
 */
export function gradientPicture(
  device: GPUDevice,
  width: number,
  height: number,
  field: GradientField,
  colors: GradientColors,
  reverse = false,
): Picture {
  const ramp = 'ramp' in colors ? colors.ramp : null;
  const table = ramp
    ? Float32Array.from(ramp, (v) => v / 255)
    : paintStopValues('stops' in colors ? colors.stops : []);
  return runGatherPass(
    device,
    GRADIENT,
    [],
    width,
    height,
    {
      shape: Math.max(0, SHAPES.indexOf(field.shape)),
      cx: field.cx,
      cy: field.cy,
      cos: Math.cos(field.direction),
      sin: Math.sin(field.direction),
      direction: field.direction,
      length: field.length,
      reverse: reverse ? 1 : 0,
      count: ramp ? 256 : table.length / 5,
      ramp: ramp ? 1 : 0,
    },
    table,
  );
}

/**
 * A tile (input 0) repeated over the picture: each pixel center's place on
 * it (`a`…`f`, `patternPlace`), its four nearest texels mixed by how much
 * shows (as a canvas pattern is filtered).
 */
const PATTERN: GatherPass = {
  name: 'pattern',
  inputs: 1,
  values: ['a', 'b', 'c', 'd', 'e', 'f'],
  code: /* wgsl */ `
fn texel(i: i32, j: i32) -> vec4f {
  let size = vec2i(textureDimensions(input0));
  let c = load0(vec2i(((i % size.x) + size.x) % size.x, ((j % size.y) + size.y) % size.y));
  return vec4f(c.rgb * c.a, c.a);
}
fn pixel(p: vec2i) -> vec4f {
  let x = f32(p.x) + 0.5;
  let y = f32(p.y) + 0.5;
  let u = values.a * x + values.c * y + values.e - 0.5;
  let v = values.b * x + values.d * y + values.f - 0.5;
  let i = floor(u);
  let j = floor(v);
  let fu = u - i;
  let fv = v - j;
  let x0 = i32(i);
  let y0 = i32(j);
  let top = mix(texel(x0, y0), texel(x0 + 1, y0), fu);
  let bottom = mix(texel(x0, y0 + 1), texel(x0 + 1, y0 + 1), fu);
  let c = mix(top, bottom, fv);
  if (c.a <= 0.0) { return vec4f(0.0); }
  return vec4f(c.rgb / c.a, c.a);
}
`,
};

/** Where a pixel falls on a tile (`style/paint.ts`'s `patternPlace`). */
export type TilePlace = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

/**
 * A new `width` × `height` picture of `tile` repeated, each pixel center
 * read from its `place` on the tile between texels; `tile` is left to the
 * caller.
 */
export function patternPicture(
  device: GPUDevice,
  tile: Picture,
  place: TilePlace,
  width: number,
  height: number,
): Picture {
  return runGatherPass(device, PATTERN, [tile], width, height, place);
}

/**
 * A drawn gradient (`core/vector-gradient.ts`'s `planeAt`): each pixel
 * center (moved by the part's corner `ox`, `oy`) taken to the gradient's
 * plane (`a`…`f`); along it for a linear one (`kind` 0), or the largest
 * circle from the focal point (`fx`, `fy`) to the unit circle through it
 * for a radial one (`kind` 1), clear where none passes. Its colors from
 * `count` stops in `table`, mixed straight.
 */
const PLANE: GatherPass = {
  name: 'drawn gradient',
  inputs: 0,
  values: [
    'ox',
    'oy',
    'kind',
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
    'fx',
    'fy',
    'count',
  ],
  table: true,
  code: /* wgsl */ `
${WGSL_PAINT_AT}
fn pixel(p: vec2i) -> vec4f {
  let x = f32(p.x) + values.ox + 0.5;
  let y = f32(p.y) + values.oy + 0.5;
  let u = values.a * x + values.c * y + values.e;
  let count = u32(values.count);
  if (values.kind < 0.5) { return paint_at(u, 0u, count); }
  let w = values.b * x + values.d * y + values.f;
  // (1 - |focus|²) t² - 2 (v · focus) t - |v|² = 0, v the point less the
  // focus: the largest root not below 0, each root found without
  // cancelling (the other from their product, -|v|² / qa).
  let v = vec2f(u - values.fx, w - values.fy);
  let focus = vec2f(values.fx, values.fy);
  let qa = 1.0 - dot(focus, focus);
  let qb = dot(v, focus);
  let qc = dot(v, v);
  var t = -1.0;
  if (abs(qa) < 1e-9) {
    if (qb < 0.0) { t = -qc / (2.0 * qb); }
    else if (qc == 0.0) { t = 0.0; }
  } else {
    let disc = qb * qb + qa * qc;
    if (disc >= 0.0) {
      let q = qb + select(-1.0, 1.0, qb >= 0.0) * sqrt(disc);
      if (q == 0.0) { t = 0.0; }
      else { t = max(q / qa, -qc / q); }
    }
  }
  if (t < 0.0) { return vec4f(0.0); }
  return paint_at(t, 0u, count);
}
`,
};

/**
 * A `width` × `height` part of a drawn gradient, its corner at (`ox`,
 * `oy`) of the picture: `stops` (`paintStopValues`) along `plane`
 * (`gradientPlane`), straight RGBA.
 */
export function planePicture(
  device: GPUDevice,
  width: number,
  height: number,
  ox: number,
  oy: number,
  plane: GradientPlane,
  stops: Float32Array,
): Picture {
  const [a, b, c, d, e, f] = plane.toPlane;
  return runGatherPass(
    device,
    PLANE,
    [],
    width,
    height,
    {
      ox,
      oy,
      kind: plane.kind === 'linear' ? 0 : 1,
      a,
      b,
      c,
      d,
      e,
      f,
      fx: plane.fx,
      fy: plane.fy,
      count: stops.length / 5,
    },
    stops,
  );
}
