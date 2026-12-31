import {
  FREEFORM_POINT,
  FREEFORM_SEGMENT,
  type FreeformSources,
} from '../../../core/paint/freeform-gradient';
import type { GradientField } from '../../../core/paint/gradient-field';
import {
  type GradientStop,
  paintStopValues,
} from '../../../core/paint/paint-geometry';
import {
  type BuiltInTile,
  patternColors,
  patternCounts,
  patternSize,
} from '../../../core/paint/pattern';
import type { GradientPlane } from '../../../core/paint/vector-gradient';
import { holdWorking } from '../../memory-budget';
import { TEXTURE } from '../flags';
import { type GatherPass, runGatherPass } from '../gather';
import { WGSL_TRIG } from '../math/trig';
import { closePicture, copyInto, newPicture, type Picture } from '../picture';
import { WGSL_PAINT_AT } from '../style-masks';

/*
 * Worker only. Paints worked out where each pixel is, in floats: a
 * gradient over a field (`core/paint/gradient-field.ts`), a tile repeated,
 * turned and scaled (a canvas pattern), and a freeform gradient's colors
 * (`core/paint/freeform-gradient.ts`). The gradient and pattern fill layers,
 * the layer style's overlays and strokes and the drawn shapes paint with
 * them.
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
${WGSL_TRIG}
const TWO_PI = 6.283185307179586;
fn along(x: f32, y: f32) -> f32 {
  let dx = x - values.cx;
  let dy = y - values.cy;
  let shape = u32(values.shape);
  if (shape == 3u) {
    // At the center, 0 as Math.atan2 gives.
    let turn = precise_atan2(dy, dx) - values.direction;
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
 * shows (as a canvas pattern is filtered). `straight`: WGSL
 * `fn straight(at: vec2i) -> vec4f`, a texel's color.
 */
const tiled = (name: string, straight: string, table = false): GatherPass => ({
  name,
  inputs: 1,
  values: ['a', 'b', 'c', 'd', 'e', 'f'],
  table,
  code: /* wgsl */ `
${straight}
fn texel(i: i32, j: i32) -> vec4f {
  let size = vec2i(textureDimensions(input0));
  let c = straight(vec2i(((i % size.x) + size.x) % size.x, ((j % size.y) + size.y) % size.y));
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
});

/** A picture's tile, its own colors. */
const PATTERN = tiled(
  'pattern',
  'fn straight(at: vec2i) -> vec4f { return load0(at); }',
);

/** A built-in pattern's: each texel how many of its samples are covered (`patternCounts`), its color that count's in `table`. */
const COUNTED_PATTERN = tiled(
  'built-in pattern',
  /* wgsl */ `
fn straight(at: vec2i) -> vec4f {
  let k = u32(round(load0(at).r * 255.0)) * 4u;
  return vec4f(table[k], table[k + 1u], table[k + 2u], table[k + 3u]);
}`,
  true,
);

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
 * A new `width` × `height` picture of a built-in pattern repeated, each
 * pixel center read from its `place` on the tile (`patternSize` pixels
 * wide) between texels. The tile is a byte a pixel, on the CPU and the GPU,
 * while it is made.
 */
export function builtInPatternPicture(
  device: GPUDevice,
  { name, side, color, background }: BuiltInTile,
  place: TilePlace,
  width: number,
  height: number,
): Picture {
  const held = patternSize(side) ** 2 * 2;
  let texture: GPUTexture | null = null;
  holdWorking(held);
  try {
    const { size, counts } = patternCounts(name, side);
    texture = device.createTexture({
      label: 'built-in pattern',
      size: [size, size],
      format: 'r8unorm',
      usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
    });
    device.queue.writeTexture({ texture }, counts, { bytesPerRow: size }, [
      size,
      size,
    ]);
    const tile = { texture, width: size, height: size };
    const colors = Float32Array.from(
      patternColors(color, background),
      (v) => v / 255,
    );
    return runGatherPass(
      device,
      COUNTED_PATTERN,
      [tile],
      width,
      height,
      place,
      colors,
    );
  } finally {
    texture?.destroy();
    holdWorking(-held);
  }
}

/**
 * A drawn gradient (`core/paint/vector-gradient.ts`'s `planeAt`): each pixel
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

/**
 * A freeform gradient (`freeformAt`): each pixel center (moved by the
 * part's corner `ox`, `oy`) taken to the box's pixels (`a`…`f`), and
 * there the colors of `points` points alone and then `segments` segments
 * (`FreeformSources`, in `table` one after the other) mixed premultiplied
 * by one over their nearness to the fourth; straight RGBA.
 */
const FREEFORM: GatherPass = {
  name: 'freeform gradient',
  inputs: 0,
  values: ['ox', 'oy', 'a', 'b', 'c', 'd', 'e', 'f', 'points', 'segments'],
  table: true,
  code: /* wgsl */ `
fn color_of(o: u32) -> vec4f {
  return vec4f(table[o], table[o + 1u], table[o + 2u], table[o + 3u]);
}
fn pixel(p: vec2i) -> vec4f {
  let x = f32(p.x) + values.ox + 0.5;
  let y = f32(p.y) + values.oy + 0.5;
  let at = vec2f(
    values.a * x + values.c * y + values.e,
    values.b * x + values.d * y + values.f
  );
  var weights = 0.0;
  var sum = vec4f(0.0);
  let points = u32(values.points);
  for (var k = 0u; k < points; k++) {
    let o = k * ${FREEFORM_POINT}u;
    let off = at - vec2f(table[o], table[o + 1u]);
    let n = dot(off, off) * table[o + 2u];
    let w = 1.0 / (n * n + 1e-9);
    weights += w;
    sum += color_of(o + 3u) * w;
  }
  let first = points * ${FREEFORM_POINT}u;
  let segments = u32(values.segments);
  for (var k = 0u; k < segments; k++) {
    let o = first + k * ${FREEFORM_SEGMENT}u;
    // The nearest place on the segment, and the colors mixed there.
    let from_start = at - vec2f(table[o], table[o + 1u]);
    let run = vec2f(table[o + 2u], table[o + 3u]);
    let t = clamp(dot(from_start, run) * table[o + 4u], 0.0, 1.0);
    let off = from_start - t * run;
    let reach = mix(table[o + 5u], table[o + 6u], t);
    let n = dot(off, off) / (reach * reach);
    let w = 1.0 / (n * n + 1e-9);
    weights += w;
    sum += mix(color_of(o + 7u), color_of(o + 11u), t) * w;
  }
  if (weights <= 0.0) { return vec4f(0.0); }
  let alpha = sum.a / weights;
  if (alpha <= 0.0) { return vec4f(0.0); }
  return vec4f(sum.rgb / (weights * alpha), alpha);
}
`,
};

/** Point-pixels one run of the freeform pass works out at most: a longer one goes in bands of rows. */
const FREEFORM_BAND = 2 ** 28;

/**
 * A `width` × `height` part of a freeform gradient, its corner at (`ox`,
 * `oy`) of the picture: `sources` worked out where each pixel's middle
 * falls in the box (`place`), straight RGBA. Every point and segment
 * weighs on every pixel; a part with many is worked out in bands.
 */
export function freeformPicture(
  device: GPUDevice,
  width: number,
  height: number,
  ox: number,
  oy: number,
  place: TilePlace,
  sources: FreeformSources,
): Picture {
  const points = sources.points.length / FREEFORM_POINT;
  const segments = sources.segments.length / FREEFORM_SEGMENT;
  const table = new Float32Array(
    sources.points.length + sources.segments.length,
  );
  table.set(sources.points);
  table.set(sources.segments, sources.points.length);
  const band = (rows: number, from: number) =>
    runGatherPass(
      device,
      FREEFORM,
      [],
      width,
      rows,
      { ox, oy: oy + from, ...place, points, segments },
      table,
    );
  const rows = Math.max(
    1,
    Math.floor(FREEFORM_BAND / (width * Math.max(1, points + segments))),
  );
  if (rows >= height) return band(height, 0);
  const out = newPicture(device, width, height);
  for (let from = 0; from < height; from += rows) {
    const part = band(Math.min(rows, height - from), from);
    copyInto(device, part, out, 0, from);
    closePicture(device, part);
  }
  return out;
}
