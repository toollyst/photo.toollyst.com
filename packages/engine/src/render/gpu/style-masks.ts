import type { GlowStyle, ShadowStyle } from '../../layers/style';
import type { BevelStyle, SatinStyle } from '../../style/bevel';
import { CONTOURS, type ContourName, contourCurve } from '../../style/contour';
import { lightOffset } from '../../style/effects';
import { blurPicture } from './blur';
import { type GatherPass, runGatherPass } from './gather';
import { distancePicture } from './math/distance';
import { WGSL_TRIG } from './math/trig';
import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. Where each layer style effect shows, on the GPU: the same
 * arithmetic as `style/effects.ts` and `style/bevel.ts`, in floats, never
 * rounded. A mask is a picture whose alpha is how much shows (0–1), its
 * color black. `unit` is the picture's pixels per % of its shorter side,
 * so a preview matches the full-size result.
 */

/** Keeps a picture made along the way, to be let go with the rest. */
export type Keep = (picture: Picture) => Picture;

/** A number in [0, 1) for a pixel, the same each time (`style/effects.ts`'s hash). */
const WGSL_DITHER = /* wgsl */ `
fn dither(x: i32, y: i32) -> f32 {
  var h = (u32(x) * 0x27d4eb2du) ^ (u32(y) * 0x165667b1u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  return f32(h ^ (h >> 16u)) / 4294967296.0;
}
`;

/** Each contour's curve (`style/contour.ts`) on `t`, in WGSL. */
const CONTOUR_CURVES: Record<ContourName, string> = {
  linear: 'return t;',
  cone: 'return 1.0 - abs(1.0 - 2.0 * t);',
  'cone-inverted': 'return abs(1.0 - 2.0 * t);',
  gaussian: 'return 0.5 - 0.5 * sin_cos_turns(0.5 * t).y;',
  'half-round': 'return sqrt(max(0.0, 1.0 - (1.0 - t) * (1.0 - t)));',
  ring: 'let s = sin_cos_turns(0.5 * t).x; return s * s;',
  'ring-double': 'let s = sin_cos_turns(t).x; return s * s;',
  'rolling-slope':
    'let s = sin_cos_turns(0.25 * t).x; return 1.0 - 0.5 * t - 0.5 * s * s;',
  'rounded-steps': `let at = t * 4.0;
      let base = min(3.0, floor(at));
      let s = clamp(at - base, 0.0, 1.0);
      return (base + s * s * (3.0 - 2.0 * s)) / 4.0;`,
  sawtooth: 'if (t >= 1.0) { return 1.0; } return fract(t * 2.0);',
  'cove-deep': 'return t * t * t;',
  'cove-shallow': 'if (t <= 0.0) { return 0.0; } return pow(t, 1.6);',
};

/** `contour(id, t)`: the contour `CONTOURS[id]`'s curve, evaluated as the CPU does. */
const WGSL_CONTOUR = /* wgsl */ `
${WGSL_TRIG}
const PI = 3.141592653589793;
fn contour(id: u32, t: f32) -> f32 {
  switch id {
${CONTOURS.map((name, id) => `    case ${id}u: { ${CONTOUR_CURVES[name]} }`).join('\n')}
    default: { return t; }
  }
}
`;

/** A contour's id for `contour` (linear, 0, for one it doesn't know). */
const contourId = (name: string | undefined) =>
  Math.max(0, CONTOURS.indexOf(name as ContourName));

/**
 * A gradient's straight RGBA at `at` 0–1 along it, from `count` stops in
 * `table` (`paintStopValues`, five floats a stop) from `start`.
 */
export const WGSL_PAINT_AT = /* wgsl */ `
fn paint_at(at: f32, start: u32, count: u32) -> vec4f {
  // How many stops are at or before at (they are sorted): a binary
  // search, so a gradient of any number of stops costs a pixel little.
  var after = 0u;
  var past = count;
  while (after < past) {
    let middle = (after + past) / 2u;
    if (table[start + middle * 5u] <= at) { after = middle + 1u; } else { past = middle; }
  }
  let first = start + 1u;
  if (after == 0u) {
    return vec4f(table[first], table[first + 1u], table[first + 2u], table[first + 3u]);
  }
  let b = start + after * 5u;
  let a = b - 5u;
  if (after == count) {
    return vec4f(table[a + 1u], table[a + 2u], table[a + 3u], table[a + 4u]);
  }
  let t = (at - table[a]) / (table[b] - table[a]);
  let lo = vec4f(table[a + 1u], table[a + 2u], table[a + 3u], table[a + 4u]);
  let hi = vec4f(table[b + 1u], table[b + 2u], table[b + 3u], table[b + 4u]);
  return lo + (hi - lo) * t;
}
`;

const ALPHA: PixelPass = {
  name: 'style alpha',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(0.0, 0.0, 0.0, color.a); }
`,
};

const INVERT: PixelPass = {
  name: 'style invert',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(0.0, 0.0, 0.0, 1.0 - color.a); }
`,
};

/** The least of a shape a pixel has any of it with (`style/alpha.ts`). */
const LEAST = 0.5 / 255;

/**
 * Input 1: where the nearest pixel with any of the shape is
 * (`distancePicture`). On from it to one that reaches further, as `grow`
 * of `style/alpha.ts`.
 */
const GROW: GatherPass = {
  name: 'style grow',
  inputs: 2,
  values: ['radius'],
  code: /* wgsl */ `
fn reach_of(q: vec2i, p: vec2i) -> f32 {
  return values.radius + load0(q).a - length(vec2f(q - p));
}
fn pixel(p: vec2i) -> vec4f {
  let own = load0(p).a;
  let near = load1(p);
  if (own >= 1.0 || values.radius + 1.0 - near.r <= 0.0) { return vec4f(0.0, 0.0, 0.0, own); }
  var at = vec2i(near.gb);
  var reach = reach_of(at, p);
  for (var more = true; more && reach < 1.0;) {
    more = false;
    let middle = at;
    for (var y = -2; y <= 2; y++) {
      for (var x = -2; x <= 2; x++) {
        let q = middle + vec2i(x, y);
        if (!has0(q) || load0(q).a < ${LEAST}) { continue; }
        let other = reach_of(q, p);
        if (other <= reach + 1e-5) { continue; }
        reach = other;
        at = q;
        more = true;
      }
    }
  }
  return vec4f(0.0, 0.0, 0.0, max(own, min(1.0, reach)));
}
`,
};

const SHIFT: GatherPass = {
  name: 'style shift',
  inputs: 1,
  values: ['dx', 'dy', 'fill'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let source = p - vec2i(i32(values.dx), i32(values.dy));
  if (!has0(source)) { return vec4f(0.0, 0.0, 0.0, values.fill); }
  return load0(source);
}
`,
};

/** Flipped, its range's share, then through its contour. */
const FADE: PixelPass = {
  name: 'style fade',
  values: ['flip', 'k', 'contour'],
  code: /* wgsl */ `
${WGSL_CONTOUR}
fn pixel(color: vec4f) -> vec4f {
  var v = select(color.a, 1.0 - color.a, values.flip > 0.5);
  v = min(1.0, v * values.k);
  v = clamp(contour(u32(values.contour), v), 0.0, 1.0);
  return vec4f(color.rgb, v);
}
`,
};

const SPECKLE: GatherPass = {
  name: 'style speckle',
  inputs: 1,
  values: ['share', 'x', 'y'],
  code: /* wgsl */ `
${WGSL_DITHER}
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  if (c.a == 0.0) { return c; }
  let k = 1.0 - values.share * dither(p.x + i32(values.x), p.y + i32(values.y));
  return vec4f(c.rgb, c.a * k);
}
`,
};

/** Input 1's red: the distance to the shape. */
const PRECISE: GatherPass = {
  name: 'style precise',
  inputs: 2,
  values: ['reach', 'solid'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let d = max(0.0, load1(p).r - 0.5);
  var fade = 1.0;
  if (d > values.solid) {
    let span = values.reach - values.solid;
    fade = select(0.0, max(0.0, 1.0 - (d - values.solid) / span), span > 0.0);
  }
  return vec4f(0.0, 0.0, 0.0, max(load0(p).a, fade));
}
`,
};

const WITHIN: GatherPass = {
  name: 'style within',
  inputs: 2,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  return vec4f(c.rgb, c.a * load1(p).a);
}
`,
};

/** The glow's colors out from its edge: `count` stops in `table`. */
const GLOW_GRADIENT: GatherPass = {
  name: 'style glow gradient',
  inputs: 1,
  values: ['scatter', 'x', 'y', 'count'],
  table: true,
  code: /* wgsl */ `
${WGSL_DITHER}
${WGSL_PAINT_AT}
fn pixel(p: vec2i) -> vec4f {
  let value = load0(p).a;
  if (value == 0.0) { return vec4f(0.0); }
  var along = 1.0 - value;
  if (values.scatter > 0.0) {
    // Another hash than the noise's, so the two do not line up.
    along += values.scatter * (dither(p.x + i32(values.x), p.y + i32(values.y) + 0x5bd1) - 0.5);
  }
  let c = paint_at(clamp(along, 0.0, 1.0), 0u, u32(values.count));
  return vec4f(c.rgb, c.a * min(1.0, value * 255.0 / 8.0));
}
`,
};

/** Two blurred, set-off copies' difference, inside the shape (input 2). */
const SATIN: GatherPass = {
  name: 'style satin',
  inputs: 3,
  values: ['contour', 'invert'],
  code: /* wgsl */ `
${WGSL_CONTOUR}
fn pixel(p: vec2i) -> vec4f {
  var v = abs(load0(p).a - load1(p).a);
  v = clamp(contour(u32(values.contour), v), 0.0, 1.0);
  if (values.invert > 0.5) { v = 1.0 - v; }
  return vec4f(0.0, 0.0, 0.0, v * load2(p).a);
}
`,
};

/**
 * A chisel bevel's height (red, 0–1) from the distances out from the
 * shape (input 1) and in from its edge (input 2). `kind`: 0 inner, 1
 * outer, 2 emboss or pillow.
 */
const CHISEL: GatherPass = {
  name: 'style chisel',
  inputs: 3,
  values: ['kind', 'reach'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let d = select(-load1(p).r, load2(p).r, load0(p).a >= 0.5);
  let kind = u32(values.kind);
  var h = d / values.reach;
  if (kind == 1u) { h = 1.0 + min(0.0, d) / values.reach; }
  if (kind == 2u) { h = 0.5 + d / (2.0 * values.reach); }
  return vec4f(clamp(h, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`,
};

/** A smooth bevel's height (red, 0–1) from the shape blurred. */
const SMOOTH: PixelPass = {
  name: 'style smooth',
  values: ['kind'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let s = color.a;
  let kind = u32(values.kind);
  var h = max(0.0, s * 2.0 - 1.0);
  if (kind == 0u) { h = smoothstep(0.0, 1.0, h); }
  if (kind == 1u) { h = min(1.0, s * 2.0); }
  if (kind == 2u) { h = s; }
  return vec4f(h, 0.0, 0.0, 1.0);
}
`,
};

/** A height's pillow (sunk at the edge) and its sides' contour. */
const HEIGHT: PixelPass = {
  name: 'style height',
  values: ['pillow', 'contour'],
  code: /* wgsl */ `
${WGSL_CONTOUR}
fn pixel(color: vec4f) -> vec4f {
  var h = color.r;
  if (values.pillow > 0.5) { h = abs(h - 0.5) * 2.0; }
  h = contour(u32(values.contour), h);
  return vec4f(h, 0.0, 0.0, 1.0);
}
`,
};

/**
 * The height (input 0's red) lit from the light (`lx`, `ly`, `lz`)
 * through the gloss contour: red the highlight, green the
 * shadow, where the bevel shows by the shape (input 1). `shows`: 0
 * inside, 1 outside, 2 both.
 */
const LIGHT: GatherPass = {
  name: 'style light',
  inputs: 2,
  values: ['slope', 'lx', 'ly', 'lz', 'flat', 'shows', 'gloss'],
  code: /* wgsl */ `
${WGSL_CONTOUR}
fn pixel(p: vec2i) -> vec4f {
  let a = load1(p).a;
  let kind = u32(values.shows);
  let shown = select(select(1.0, 1.0 - a, kind == 1u), a, kind == 0u);
  if (shown <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let gx = (load0(p + vec2i(1, 0)).r - load0(p - vec2i(1, 0)).r) / 2.0 * values.slope;
  let gy = (load0(p + vec2i(0, 1)).r - load0(p - vec2i(0, 1)).r) / 2.0 * values.slope;
  let n = sqrt(gx * gx + gy * gy + 1.0);
  let lit = contour(u32(values.gloss), max(0.0, (-gx * values.lx - gy * values.ly + values.lz) / n));
  let change = lit - values.flat;
  if (change > 0.0) {
    return vec4f(min(1.0, change / (1.0 - values.flat + 1e-3)) * shown, 0.0, 0.0, 1.0);
  }
  return vec4f(0.0, min(1.0, -change / (values.flat + 1e-3)) * shown, 0.0, 1.0);
}
`,
};

/** The effects' masks on `device`, each picture made kept by `keep`. */
export function styleMasks(device: GPUDevice, keep: Keep) {
  const pixel = (
    pass: PixelPass,
    input: Picture,
    values: Record<string, number> = {},
    table?: Float32Array,
  ) => keep(runPixelPass(device, pass, input, values, table));
  const gather = (
    pass: GatherPass,
    inputs: Picture[],
    values: Record<string, number> = {},
    table?: Float32Array,
  ) =>
    keep(
      runGatherPass(
        device,
        pass,
        inputs,
        inputs[0].width,
        inputs[0].height,
        values,
        table,
      ),
    );
  const distance = (mask: Picture) => keep(distancePicture(device, mask));

  const alphaOf = (picture: Picture) => pixel(ALPHA, picture);
  const invert = (mask: Picture) => pixel(INVERT, mask);
  const grow = (mask: Picture, radius: number) =>
    radius <= 0
      ? mask
      : gather(GROW, [mask, keep(distancePicture(device, mask, LEAST))], {
          radius,
        });
  const shrink = (mask: Picture, radius: number) =>
    radius <= 0 ? mask : invert(grow(invert(mask), radius));
  const blur = (mask: Picture, sigma: number) =>
    keep(blurPicture(device, mask, sigma));
  /** Moved whole pixels (rounded as `style/alpha.ts` rounds); `fill` (0–1) comes in. */
  const shift = (mask: Picture, dx: number, dy: number, fill = 0) =>
    gather(SHIFT, [mask], { dx: Math.round(dx), dy: Math.round(dy), fill });
  /** Flipped, its range's share and its contour, as `ranged` and `contoured` do. */
  const fade = (
    mask: Picture,
    { flip = false, range = 50, contour = 'linear' } = {},
  ) => {
    const k = range === 50 ? 1 : 50 / Math.max(1, Math.min(100, range));
    const id = contourId(contour);
    if (!flip && k === 1 && !id) return mask;
    return pixel(FADE, mask, { flip: flip ? 1 : 0, k, contour: id });
  };
  /** Specks left out, by where each pixel is in the picture (`x`, `y` the window's corner). */
  const speckle = (
    mask: Picture,
    noise: number | undefined,
    x: number,
    y: number,
  ) =>
    noise && noise > 0
      ? gather(SPECKLE, [mask], { share: Math.min(100, noise) / 100, x, y })
      : mask;
  const within = (mask: Picture, shape: Picture) =>
    gather(WITHIN, [mask, shape]);

  /** A shadow or glow of `mask`: grown by its spread's share, the rest blurred, set off from the light. */
  const cast = (
    mask: Picture,
    effect: Pick<ShadowStyle, 'size' | 'spread'> &
      Partial<Pick<ShadowStyle, 'angle' | 'distance'>>,
    unit: number,
    fill: number,
  ) => {
    const size = effect.size * unit;
    const solid = (size * effect.spread) / 100;
    const soft = blur(grow(mask, solid), (size - solid) / 2);
    if (!effect.distance) return soft;
    const { dx, dy } = lightOffset(effect.angle ?? 0, effect.distance * unit);
    return shift(soft, dx, dy, fill);
  };
  /** Photoshop's Precise glow: solid for the spread, then fading by distance. */
  const precise = (
    mask: Picture,
    { size, spread }: Pick<GlowStyle, 'size' | 'spread'>,
    unit: number,
  ) => {
    const reach = size * unit;
    return gather(PRECISE, [mask, distance(mask)], {
      reach,
      solid: (reach * spread) / 100,
    });
  };

  const stroke = (
    alpha: Picture,
    width: number,
    position: 'outside' | 'inside' | 'center',
    unit: number,
  ) => {
    const px = width * unit;
    const out =
      position === 'outside' ? px : position === 'center' ? px / 2 : 0;
    const into =
      position === 'inside' ? px : position === 'center' ? px / 2 : 0;
    return {
      outside: out > 0 ? grow(alpha, out) : null,
      inside: into > 0 ? invert(shrink(alpha, into)) : null,
    };
  };

  return {
    alphaOf,
    invert,
    grow,
    shrink,
    within,
    speckle,
    dropShadow: (alpha: Picture, shadow: ShadowStyle, unit: number) =>
      fade(cast(alpha, shadow, unit, 0), { contour: shadow.contour }),
    outerGlow: (alpha: Picture, glow: GlowStyle, unit: number) =>
      fade(
        glow.precise
          ? precise(alpha, glow, unit)
          : cast(alpha, { size: glow.size, spread: glow.spread }, unit, 0),
        { range: glow.range, contour: glow.contour },
      ),
    innerShadow: (alpha: Picture, shadow: ShadowStyle, unit: number) =>
      fade(cast(invert(alpha), shadow, unit, 1), { contour: shadow.contour }),
    innerGlow: (alpha: Picture, glow: GlowStyle, unit: number) => {
      const clear = invert(alpha);
      const edge = glow.precise
        ? precise(clear, glow, unit)
        : cast(clear, { size: glow.size, spread: glow.spread }, unit, 1);
      return fade(edge, {
        flip: glow.source === 'center',
        range: glow.range,
        contour: glow.contour,
      });
    },
    /** A glow in its gradient's colors (`stops`: `paintStopValues`), its colors scattered by `jitter`. */
    glowColors: (
      mask: Picture,
      stops: Float32Array,
      jitter: number,
      x: number,
      y: number,
    ) =>
      gather(
        GLOW_GRADIENT,
        [mask],
        {
          scatter: Math.min(100, Math.max(0, jitter)) / 100,
          x,
          y,
          count: stops.length / 5,
        },
        stops,
      ),
    /** A stroke's part outside the shape (under it) and inside it (on it). */
    stroke,
    /** A stroke round shapes of their own, kept beside and inside them (`outlinedMasks`). */
    outlined: (...of: Parameters<typeof stroke>) => {
      const [outline] = of;
      const { outside, inside } = stroke(...of);
      return {
        outside: outside && within(outside, invert(outline)),
        inside: inside && within(inside, outline),
      };
    },
    satin: (alpha: Picture, satin: SatinStyle, unit: number) => {
      const radians = (satin.angle * Math.PI) / 180;
      const d = satin.distance * unit;
      const dx = Math.cos(radians) * d;
      const dy = -Math.sin(radians) * d;
      const sigma = (satin.size * unit) / 2;
      const a = blur(shift(alpha, dx, dy), sigma);
      const b = blur(shift(alpha, -dx, -dy), sigma);
      return gather(SATIN, [a, b, alpha], {
        contour: contourId(satin.contour),
        invert: satin.invert ? 1 : 0,
      });
    },
    /** A bevel's highlight (red) and shadow (green) in one picture. */
    bevel: (alpha: Picture, style: BevelStyle, unit: number) => {
      const size = Math.max(1, style.size * unit);
      const both = style.kind === 'emboss' || style.kind === 'pillow';
      const kind = style.kind === 'inner' ? 0 : style.kind === 'outer' ? 1 : 2;
      const raw =
        style.technique === 'chisel'
          ? gather(CHISEL, [alpha, distance(alpha), distance(invert(alpha))], {
              kind,
              reach: both ? size / 2 : size,
            })
          : pixel(SMOOTH, blur(alpha, (both ? size / 2 : size) / 2), {
              kind,
            });
      const sides = contourId(style.contour);
      const field =
        style.kind === 'pillow' || sides
          ? pixel(HEIGHT, raw, {
              pillow: style.kind === 'pillow' ? 1 : 0,
              contour: sides,
            })
          : raw;
      const angle = (style.angle * Math.PI) / 180;
      const altitude =
        (Math.max(0, Math.min(90, style.altitude)) * Math.PI) / 180;
      const lz = Math.sin(altitude);
      const lit = gather(LIGHT, [field, alpha], {
        // How steep: a depth of 100 % rises the size's height over the size.
        slope: (size * ((style.down ? -1 : 1) * style.depth)) / 100,
        lx: Math.cos(angle) * Math.cos(altitude),
        ly: -Math.sin(angle) * Math.cos(altitude),
        lz,
        flat: contourCurve(style.gloss)(lz),
        shows: kind,
        gloss: contourId(style.gloss),
      });
      const soften = style.soften * unit;
      return soften > 0.3 ? blur(lit, soften / 2) : lit;
    },
  };
}
