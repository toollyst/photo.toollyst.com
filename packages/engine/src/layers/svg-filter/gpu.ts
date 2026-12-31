import {
  coneCosine,
  distantVector,
  type FilterOps,
  filterSpaceOf,
  readSvgFilter,
  runFilterWith,
  spotAxis,
  TURBULENCE_OFFSET,
  type Turbulence,
} from '../../filters/svg-filter';
import { BLEND_CODES, WGSL_BLEND_CHANNEL } from '../../render/gpu/blend';
import { clearEdgeBlurPicture } from '../../render/gpu/blur';
import { emptyPicture } from '../../render/gpu/empty';
import {
  FIXED_LIMBS,
  fixedLimbs,
  WGSL_PHASE,
} from '../../render/gpu/math/phase';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { TransferFunction } from '../../svg/import/filter';
import type { svgFilter } from './spec';

/*
 * Worker only. An SVG filter for the GPU engine (`render.ts`): the same
 * graph (`filters/svg-filter.ts`'s `runFilterWith`, the numbers each
 * primitive is given worked out once for both) with each primitive a GPU
 * pass on premultiplied floats, unrounded, as the CPU's floats do it.
 * Linear light and sRGB by the same curve (`WGSL_COLOR`), nothing clipped
 * where the CPU doesn't clip. The noise's lattice is read in whole
 * numbers (`phase.ts`), so a filter's origin far out keeps its place.
 */

/** Premultiplied, past the alpha as the CPU's planes are. */
const PREMULTIPLY: PixelPass = {
  name: 'svg premultiply',
  values: [],
  code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f { return vec4f(c.rgb * c.a, c.a); }
`,
};

/** Straight again: where nothing shows, black (its alpha kept, as the CPU's bridge kept it). */
const UNPREMULTIPLY: PixelPass = {
  name: 'svg unpremultiply',
  values: [],
  code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f {
  if (c.a <= 0.0) { return vec4f(0.0, 0.0, 0.0, c.a); }
  return vec4f(c.rgb / c.a, c.a);
}
`,
};

const IN_SPACE: PixelPass = {
  name: 'svg color space',
  values: ['to_light'],
  code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f {
  if (c.a <= 0.0) { return vec4f(0.0, 0.0, 0.0, c.a); }
  let v = c.rgb / c.a;
  var o = vec3f(encoded_of(v.r), encoded_of(v.g), encoded_of(v.b));
  if (values.to_light == 1.0) {
    o = vec3f(linear_of(v.r), linear_of(v.g), linear_of(v.b));
  }
  return vec4f(o * c.a, c.a);
}
`,
};

const ALPHA: PixelPass = {
  name: 'svg alpha',
  values: [],
  code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f { return vec4f(0.0, 0.0, 0.0, c.a); }
`,
};

/** A pixel of the input, nothing past its edges. */
const WGSL_CLEAR_TAP = /* wgsl */ `
fn clear_tap(p: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(input));
  if (any(p < vec2i(0)) || any(p >= size)) { return vec4f(0.0); }
  return textureLoad(input, vec2u(p), 0);
}
// Each value 0–1, no color past its alpha.
fn clamped(c: vec4f) -> vec4f {
  let a = clamp(c.a, 0.0, 1.0);
  return vec4f(clamp(c.rgb, vec3f(0.0), vec3f(a)), a);
}
`;

const OFFSET: PixelPass = {
  name: 'svg offset',
  values: ['dx', 'dy'],
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
fn pixel(c: vec4f) -> vec4f {
  return clear_tap(vec2i(here) - vec2i(i32(values.dx), i32(values.dy)));
}
`,
};

/** `core`'s composite operators, by number. */
const OPERATORS = {
  over: 0,
  in: 1,
  out: 2,
  atop: 3,
  xor: 4,
  lighter: 5,
  arithmetic: 6,
} as const;

const COMPOSITE: PixelPass = {
  name: 'svg composite',
  values: ['way', 'k1', 'k2', 'k3', 'k4'],
  pictures: ['under'],
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
fn pixel(s: vec4f) -> vec4f {
  let b = textureLoad(under, here, 0);
  let op = u32(values.way);
  var o: vec4f;
  switch op {
    case 1u: { o = s * b.a; }
    case 2u: { o = s * (1.0 - b.a); }
    case 3u: { o = s * b.a + b * (1.0 - s.a); }
    case 4u: { o = s * (1.0 - b.a) + b * (1.0 - s.a); }
    case 5u: { o = s + b; }
    case 6u: { o = values.k1 * s * b + values.k2 * s + values.k3 * b + values.k4; }
    default: { o = s + b * (1.0 - s.a); }
  }
  return clamped(o);
}
`,
};

const BLEND: PixelPass = {
  name: 'svg blend',
  values: ['mode'],
  pictures: ['under'],
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
${WGSL_BLEND_CHANNEL}
fn pixel(s: vec4f) -> vec4f {
  let b = textureLoad(under, here, 0);
  let mode = u32(values.mode);
  let cs = select(vec3f(0.0), s.rgb / s.a, s.a > 0.0);
  let cb = select(vec3f(0.0), b.rgb / b.a, b.a > 0.0);
  let mixed = vec3f(
    blend_channel(mode, cb.r, cs.r),
    blend_channel(mode, cb.g, cs.g),
    blend_channel(mode, cb.b, cs.b),
  );
  let rgb = (1.0 - b.a) * s.rgb + (1.0 - s.a) * b.rgb + s.a * b.a * mixed;
  return clamped(vec4f(rgb, s.a + b.a - s.a * b.a));
}
`,
};

/** The input over `under`, both premultiplied. */
const OVER: PixelPass = {
  name: 'svg over',
  values: [],
  pictures: ['under'],
  code: /* wgsl */ `
fn pixel(s: vec4f) -> vec4f {
  return s + textureLoad(under, here, 0) * (1.0 - s.a);
}
`,
};

/** An unpremultiplied change, then premultiplied again and clamped, as `perPixel`. */
const WGSL_PER_PIXEL = /* wgsl */ `
fn straight(c: vec4f) -> vec4f {
  return vec4f(select(vec3f(0.0), c.rgb / c.a, c.a > 0.0), c.a);
}
fn premultiplied_clamped(c: vec4f) -> vec4f {
  let a = clamp(c.a, 0.0, 1.0);
  return vec4f(clamp(c.rgb, vec3f(0.0), vec3f(1.0)) * a, a);
}
`;

const MATRIX_VALUES = Array.from({ length: 20 }, (_, i) => `m${i}`);

const COLOR_MATRIX: PixelPass = {
  name: 'svg color matrix',
  values: MATRIX_VALUES,
  code: /* wgsl */ `
${WGSL_PER_PIXEL}
fn pixel(c: vec4f) -> vec4f {
  let v = straight(c);
  let r = values.m0 * v.r + values.m1 * v.g + values.m2 * v.b + values.m3 * v.a + values.m4;
  let g = values.m5 * v.r + values.m6 * v.g + values.m7 * v.b + values.m8 * v.a + values.m9;
  let b = values.m10 * v.r + values.m11 * v.g + values.m12 * v.b + values.m13 * v.a + values.m14;
  let a = values.m15 * v.r + values.m16 * v.g + values.m17 * v.b + values.m18 * v.a + values.m19;
  return premultiplied_clamped(vec4f(r, g, b, a));
}
`,
};

/** Each channel's function: its kind, three numbers, where its table starts and how long it is. */
const TRANSFER_SLOTS = 6;
const TRANSFER_KINDS = {
  identity: 0,
  linear: 1,
  gamma: 2,
  table: 3,
  discrete: 4,
} as const;

const TRANSFER: PixelPass = {
  name: 'svg transfer',
  values: [],
  table: true,
  code: /* wgsl */ `
${WGSL_PER_PIXEL}
fn transfer_at(channel: u32, c: f32) -> f32 {
  let at = channel * ${TRANSFER_SLOTS}u;
  let kind = u32(table[at]);
  switch kind {
    case 1u: { return table[at + 1u] * c + table[at + 2u]; }
    case 2u: {
      // amplitude × max(0, c)^exponent + offset; 0 to a power as JavaScript
      // has it (1/0 as the largest float, clamped to 1 after).
      let e = table[at + 2u];
      let base = max(0.0, c);
      var p = pow(base, e);
      if (base <= 0.0) { p = select(select(3.0e38, 1.0, e == 0.0), 0.0, e > 0.0); }
      return table[at + 1u] * p + table[at + 3u];
    }
    case 3u: {
      let start = u32(table[at + 4u]);
      let n = table[at + 5u] - 1.0;
      if (n < 1.0) { return table[start]; }
      let k = min(n - 1.0, max(0.0, floor(c * n)));
      let v0 = table[start + u32(k)];
      let v1 = table[start + u32(k) + 1u];
      return v0 + (c * n - k) * (v1 - v0);
    }
    case 4u: {
      let start = u32(table[at + 4u]);
      let n = table[at + 5u];
      return table[start + u32(min(n - 1.0, max(0.0, floor(c * n))))];
    }
    default: { return c; }
  }
}
fn pixel(c: vec4f) -> vec4f {
  let v = straight(c);
  return premultiplied_clamped(vec4f(
    transfer_at(0u, v.r),
    transfer_at(1u, v.g),
    transfer_at(2u, v.b),
    transfer_at(3u, v.a),
  ));
}
`,
};

function transferTable(fns: readonly TransferFunction[]): Float32Array {
  const head: number[] = [];
  const values: number[] = [];
  for (const fn of fns) {
    const start = TRANSFER_SLOTS * 4 + values.length;
    switch (fn.type) {
      case 'linear':
        head.push(TRANSFER_KINDS.linear, fn.slope, fn.intercept, 0, 0, 0);
        break;
      case 'gamma':
        head.push(
          TRANSFER_KINDS.gamma,
          fn.amplitude,
          fn.exponent,
          fn.offset,
          0,
          0,
        );
        break;
      case 'table':
      case 'discrete':
        head.push(TRANSFER_KINDS[fn.type], 0, 0, 0, start, fn.values.length);
        values.push(...fn.values);
        break;
      default:
        head.push(TRANSFER_KINDS.identity, 0, 0, 0, 0, 0);
    }
  }
  return Float32Array.from([...head, ...values]);
}

/** The least or most along a line, rows or columns, past the edge see-through. */
const MORPHOLOGY: PixelPass = {
  name: 'svg morphology',
  values: ['radius', 'across', 'most'],
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
fn pixel(c: vec4f) -> vec4f {
  let r = i32(values.radius);
  let step = select(vec2i(0, 1), vec2i(1, 0), values.across == 1.0);
  var m = c;
  for (var d = -r; d <= r; d++) {
    let v = clear_tap(vec2i(here) + step * d);
    m = select(min(m, v), max(m, v), values.most == 1.0);
  }
  return m;
}
`,
};

const EDGES = { duplicate: 0, wrap: 1, none: 2 } as const;

const CONVOLVE: PixelPass = {
  name: 'svg convolve',
  values: ['count', 'divisor', 'bias', 'keep_alpha', 'edge'],
  table: true,
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
fn convolve_tap(p: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(input));
  var q = p;
  if (any(q < vec2i(0)) || any(q >= size)) {
    if (values.edge == 2.0) { return vec4f(0.0); }
    if (values.edge == 1.0) {
      q = ((q % size) + size) % size;
    } else {
      q = clamp(q, vec2i(0), size - 1);
    }
  }
  let v = textureLoad(input, vec2u(q), 0);
  if (values.keep_alpha == 1.0) {
    return vec4f(select(vec3f(0.0), v.rgb / v.a, v.a > 0.0), v.a);
  }
  return v;
}
fn pixel(c: vec4f) -> vec4f {
  var total = vec4f(0.0);
  let count = u32(values.count);
  for (var i = 0u; i < count; i++) {
    let d = vec2i(i32(table[i * 3u]), i32(table[i * 3u + 1u]));
    total += convolve_tap(vec2i(here) + d) * table[i * 3u + 2u];
  }
  if (values.keep_alpha == 1.0) {
    let rgb = clamp(total.rgb / values.divisor + values.bias, vec3f(0.0), vec3f(1.0)) * c.a;
    return clamped(vec4f(rgb, c.a));
  }
  return clamped(total / values.divisor + values.bias * c.a);
}
`,
};

/** The noise's lattice in the table: the selector, then each channel's gradients. */
const SELECTOR_SIZE = 514;
const GRADIENTS_AT = SELECTOR_SIZE;
/** Each octave in the table after the lattice: its x and y phases, then its stitch. */
const OCTAVE_FLOATS = FIXED_LIMBS * 4 + 5;
const OCTAVES_AT = GRADIENTS_AT + 4 * SELECTOR_SIZE * 2;

const TURBULENCE: PixelPass = {
  name: 'svg turbulence',
  values: ['octaves', 'fractal'],
  table: true,
  code: /* wgsl */ `
${WGSL_PHASE}
fn selected(i: i32) -> i32 { return i32(table[u32(i)]); }
fn gradient_at(channel: u32, i: i32) -> vec2f {
  let at = ${GRADIENTS_AT}u + channel * ${SELECTOR_SIZE * 2}u + u32(i) * 2u;
  return vec2f(table[at], table[at + 1u]);
}
fn s_curve(t: f32) -> f32 { return t * t * (3.0 - 2.0 * t); }
// Math.trunc's whole part and what is left, from the floor's.
fn truncated(p: Phase) -> Phase {
  if (p.whole < 0 && p.fraction > 0.0) {
    return Phase(p.whole + 1, p.fraction - 1.0);
  }
  return p;
}
fn pixel(c: vec4f) -> vec4f {
  var sum = vec4f(0.0);
  var ratio = 1.0;
  let octaves = u32(values.octaves);
  for (var o = 0u; o < octaves; o++) {
    let at = ${OCTAVES_AT}u + o * ${OCTAVE_FLOATS}u;
    let tx = truncated(fixed_phase(here.x, at));
    let ty = truncated(fixed_phase(here.y, at + ${FIXED_LIMBS * 2}u));
    var bx0 = tx.whole & 255;
    var bx1 = (bx0 + 1) & 255;
    var by0 = ty.whole & 255;
    var by1 = (by0 + 1) & 255;
    let stitch = at + ${FIXED_LIMBS * 4}u;
    if (table[stitch] == 1.0) {
      let width = i32(table[stitch + 1u]);
      let wrap_x = i32(table[stitch + 2u]);
      let height = i32(table[stitch + 3u]);
      let wrap_y = i32(table[stitch + 4u]);
      if (bx0 >= wrap_x) { bx0 -= width; }
      if (bx1 >= wrap_x) { bx1 -= width; }
      if (by0 >= wrap_y) { by0 -= height; }
      if (by1 >= wrap_y) { by1 -= height; }
      bx0 &= 255;
      bx1 &= 255;
      by0 &= 255;
      by1 &= 255;
    }
    let i = selected(bx0);
    let j = selected(bx1);
    let b00 = selected(i + by0);
    let b10 = selected(j + by0);
    let b01 = selected(i + by1);
    let b11 = selected(j + by1);
    let rx0 = tx.fraction;
    let rx1 = rx0 - 1.0;
    let ry0 = ty.fraction;
    let ry1 = ry0 - 1.0;
    let sx = s_curve(rx0);
    let sy = s_curve(ry0);
    var n = vec4f(0.0);
    for (var ch = 0u; ch < 4u; ch++) {
      let g00 = gradient_at(ch, b00);
      let g10 = gradient_at(ch, b10);
      let g01 = gradient_at(ch, b01);
      let g11 = gradient_at(ch, b11);
      let a = mix(rx0 * g00.x + ry0 * g00.y, rx1 * g10.x + ry0 * g10.y, sx);
      let b = mix(rx0 * g01.x + ry1 * g01.y, rx1 * g11.x + ry1 * g11.y, sx);
      n[ch] = mix(a, b, sy);
    }
    sum += select(abs(n), n, values.fractal == 1.0) / ratio;
    ratio *= 2.0;
  }
  let rgba = clamp(select(sum, (sum + 1.0) / 2.0, values.fractal == 1.0), vec4f(0.0), vec4f(1.0));
  return vec4f(rgba.rgb * rgba.a, rgba.a);
}
`,
};

/**
 * The noise's table: its lattice, then for each octave where its x and y
 * read the lattice (x × k + c, `fixedLimbs`) and its stitch.
 */
export function turbulenceTable({
  plan,
  lattice,
  space,
}: Turbulence): Float32Array {
  const table = new Float32Array(
    OCTAVES_AT + plan.stitches.length * OCTAVE_FLOATS,
  );
  table.set(lattice.selector, 0);
  lattice.gradient.forEach((each, channel) => {
    table.set(each, GRADIENTS_AT + channel * SELECTOR_SIZE * 2);
  });
  plan.stitches.forEach((stitch, octave) => {
    const at = OCTAVES_AT + octave * OCTAVE_FLOATS;
    const times = 2 ** octave;
    // t = (origin + n / scale) × base × 2^octave + the lattice's offset.
    const axis = (base: number, origin: number) => [
      ...fixedLimbs((base / space.scale) * times),
      ...fixedLimbs(origin * base * times + TURBULENCE_OFFSET),
    ];
    table.set(axis(plan.baseX, space.originX), at);
    table.set(axis(plan.baseY, space.originY), at + FIXED_LIMBS * 2);
    if (stitch) {
      // A cell is 0–255: only whether it reaches a wrap and its width's
      // last 8 bits count.
      const wrap = (v: number) => Math.min(256, Math.max(-1, v));
      table.set(
        [
          1,
          stitch.width & 255,
          wrap(stitch.wrapX),
          stitch.height & 255,
          wrap(stitch.wrapY),
        ],
        at + FIXED_LIMBS * 4,
      );
    }
  });
  return table;
}

const DISPLACEMENT: PixelPass = {
  name: 'svg displacement',
  values: ['scale', 'xc', 'yc'],
  pictures: ['map'],
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
fn pixel(c: vec4f) -> vec4f {
  let m = textureLoad(map, here, 0);
  // The map's own colors, not premultiplied.
  let v = vec4f(select(vec3f(0.0), m.rgb / m.a, m.a > 0.0), m.a);
  let d = values.scale * (vec2f(v[u32(values.xc)], v[u32(values.yc)]) - 0.5);
  let f = floor(d);
  let k = d - f;
  let p = vec2i(here) + vec2i(f);
  let top = clear_tap(p) * (1.0 - k.x) + clear_tap(p + vec2i(1, 0)) * k.x;
  let bottom = clear_tap(p + vec2i(0, 1)) * (1.0 - k.x) + clear_tap(p + vec2i(1, 1)) * k.x;
  return top * (1.0 - k.y) + bottom * k.y;
}
`,
};

const LIGHT_KINDS = { distant: 0, point: 1, spot: 2 } as const;

const LIGHTING: PixelPass = {
  name: 'svg lighting',
  values: [
    'specular',
    'surface',
    'strength',
    'exponent',
    'lr',
    'lg',
    'lb',
    'ahead',
    'behind',
    'kind',
    'lx',
    'ly',
    'lz',
    'ax',
    'ay',
    'az',
    'cone',
    'spot_exponent',
    'scale',
  ],
  code: /* wgsl */ `
fn alpha_at(dx: f32, dy: f32) -> f32 {
  return load_at(input, vec2i(here) + vec2i(i32(dx), i32(dy))).a;
}
fn pixel(c: vec4f) -> vec4f {
  let p = values.ahead;
  let m = values.behind;
  let nx = -values.surface * 0.25 * (alpha_at(p, m) + 2.0 * alpha_at(p, 0.0) + alpha_at(p, p) -
    (alpha_at(m, m) + 2.0 * alpha_at(m, 0.0) + alpha_at(m, p)));
  let ny = -values.surface * 0.25 * (alpha_at(m, p) + 2.0 * alpha_at(0.0, p) + alpha_at(p, p) -
    (alpha_at(m, m) + 2.0 * alpha_at(0.0, m) + alpha_at(p, m)));
  let n = vec3f(nx, ny, 1.0) / length(vec3f(nx, ny, 1.0));
  var l = vec3f(values.lx, values.ly, values.lz);
  var shade = 1.0;
  if (values.kind != 0.0) {
    // The light from this pixel's middle, in user units from the origin.
    let u = (vec2f(here) + 0.5) / values.scale;
    let v = vec3f(values.lx - u.x, values.ly - u.y, values.lz - values.surface * c.a);
    let len = length(v);
    l = v / select(len, 1.0, len == 0.0);
    if (values.kind == 2.0) {
      let minus_ls = -dot(l, vec3f(values.ax, values.ay, values.az));
      if (minus_ls <= 0.0 || (values.cone >= -1.0 && minus_ls < values.cone)) {
        shade = 0.0;
      } else {
        shade = pow(minus_ls, values.spot_exponent);
      }
    }
  }
  var factor: f32;
  if (values.specular == 1.0) {
    let h = l + vec3f(0.0, 0.0, 1.0);
    let hl = length(h);
    let nh = max(0.0, dot(n, h) / select(hl, 1.0, hl == 0.0));
    factor = values.strength * select(pow(nh, values.exponent), 0.0, nh <= 0.0);
  } else {
    factor = values.strength * max(0.0, dot(n, l));
  }
  let rgb = min(vec3f(1.0), factor * vec3f(values.lr, values.lg, values.lb) * shade);
  if (values.specular == 1.0) {
    return vec4f(rgb, max(rgb.r, max(rgb.g, rgb.b)));
  }
  return vec4f(rgb, 1.0);
}
`,
};

/** A drop shadow's color times the input's alpha, moved. */
const SHADOW: PixelPass = {
  name: 'svg shadow',
  values: ['dx', 'dy', 'r', 'g', 'b', 'a'],
  code: /* wgsl */ `
${WGSL_CLEAR_TAP}
fn pixel(c: vec4f) -> vec4f {
  let alpha = clear_tap(vec2i(here) - vec2i(i32(values.dx), i32(values.dy))).a;
  return vec4f(values.r, values.g, values.b, values.a) * alpha;
}
`,
};

/** The filter's primitives as GPU passes on `width` × `height` pictures. */
function gpuOps(
  device: GPUDevice,
  width: number,
  height: number,
  made: Set<Picture>,
): FilterOps<Picture> {
  const kept = (picture: Picture) => {
    made.add(picture);
    return picture;
  };
  const run = (
    pass: PixelPass,
    input: Picture,
    values: Record<string, number> = {},
    inputs?: Parameters<typeof runPixelPass>[4],
  ) => kept(runPixelPass(device, pass, input, values, inputs));
  const ops: FilterOps<Picture> = {
    inSpace: (image, linear) =>
      run(IN_SPACE, image, { to_light: linear ? 1 : 0 }),
    alphaOf: (image) => run(ALPHA, image),
    clear: () => kept(emptyPicture(device, width, height)),
    blur(image, sx, sy) {
      const out = clearEdgeBlurPicture(device, image, sx, sy);
      return out === image ? image : kept(out);
    },
    offset: (image, dx, dy) => run(OFFSET, image, { dx, dy }),
    flood: (color) => kept(emptyPicture(device, width, height, color)),
    composite: (top, under, operator, [k1, k2, k3, k4]) =>
      run(
        COMPOSITE,
        top,
        { way: OPERATORS[operator], k1, k2, k3, k4 },
        { pictures: { under } },
      ),
    blend: (top, under, mode) =>
      run(
        BLEND,
        top,
        { mode: BLEND_CODES[mode] ?? 0 },
        { pictures: { under } },
      ),
    merge(layers) {
      let out = ops.clear();
      for (const layer of layers) {
        const next = run(OVER, layer, {}, { pictures: { under: out } });
        ops.release?.(out);
        out = next;
      }
      return out;
    },
    colorMatrix: (image, matrix) =>
      run(
        COLOR_MATRIX,
        image,
        Object.fromEntries(MATRIX_VALUES.map((name, i) => [name, matrix[i]])),
      ),
    transfer: (image, fns) =>
      run(TRANSFER, image, {}, { table: transferTable(fns) }),
    morphology(image, rx, ry, dilate) {
      let out = image;
      for (const [radius, across] of [
        [rx, 1],
        [ry, 0],
      ] as const) {
        if (radius < 1) continue;
        const next = run(MORPHOLOGY, out, {
          radius,
          across,
          most: dilate ? 1 : 0,
        });
        if (out !== image) ops.release?.(out);
        out = next;
      }
      return out === image ? ops.copy(image) : out;
    },
    convolve(image, { taps, divisor, bias, preserveAlpha, edge }) {
      const table = new Float32Array(taps.length * 3);
      taps.forEach(({ dx, dy, weight }, i) => {
        table.set([dx, dy, weight], i * 3);
      });
      return run(
        CONVOLVE,
        image,
        {
          count: taps.length,
          divisor,
          bias,
          keep_alpha: preserveAlpha ? 1 : 0,
          edge: EDGES[edge],
        },
        { table },
      );
    },
    turbulence(noise) {
      // A blank picture of the size to work each pixel out on.
      const blank = ops.clear();
      const out = run(
        TURBULENCE,
        blank,
        {
          octaves: noise.plan.stitches.length,
          fractal: noise.plan.fractal ? 1 : 0,
        },
        { table: turbulenceTable(noise) },
      );
      ops.release?.(blank);
      return out;
    },
    displacement: (image, map, scale, xc, yc) =>
      run(DISPLACEMENT, image, { scale, xc, yc }, { pictures: { map } }),
    lighting(image, lighting) {
      const { light, space } = lighting;
      const axis = spotAxis(light) ?? [0, 0, 0];
      const where =
        light.kind === 'distant'
          ? distantVector(light.azimuth, light.elevation)
          : [light.x - space.originX, light.y - space.originY, light.z];
      return run(LIGHTING, image, {
        specular: lighting.specular ? 1 : 0,
        surface: lighting.surface,
        strength: lighting.constant,
        exponent: lighting.exponent,
        lr: lighting.color[0],
        lg: lighting.color[1],
        lb: lighting.color[2],
        // The pixels a user unit on, as Math.round finds them.
        ahead: Math.round(lighting.reach),
        behind: Math.round(-lighting.reach),
        kind: LIGHT_KINDS[light.kind],
        lx: where[0],
        ly: where[1],
        lz: where[2],
        ax: axis[0],
        ay: axis[1],
        az: axis[2],
        cone: coneCosine(light) ?? -2,
        spot_exponent: light.kind === 'spot' ? (light.exponent ?? 1) : 1,
        scale: space.scale,
      });
    },
    dropShadow(image, { color, dx, dy, sx, sy }) {
      const [r, g, b, a] = color;
      const shadow = run(SHADOW, image, { dx, dy, r, g, b, a });
      const blurred = ops.blur(shadow, sx, sy);
      if (blurred !== shadow) ops.release?.(shadow);
      const out = run(OVER, image, {}, { pictures: { under: blurred } });
      ops.release?.(blurred);
      return out;
    },
    // Pictures are never written once made: the same one serves.
    copy: (image) => image,
    release(image) {
      if (!made.delete(image)) return;
      closePicture(device, image);
    },
  };
  return ops;
}

export const gpuSvgFilter: GpuRenderer<typeof svgFilter.props> = (
  input,
  props,
  { device, scale },
) => {
  const space = filterSpaceOf({
    scale: props.unit * scale,
    originX: props.originX,
    originY: props.originY,
  });
  const filter = readSvgFilter(props.filter);
  if (!filter || !(space.scale > 0)) return input;
  const { width, height } = input;
  const made = new Set<Picture>();
  const source = runPixelPass(device, PREMULTIPLY, input, {});
  try {
    const result = runFilterWith(
      filter,
      source,
      { width, height },
      space,
      gpuOps(device, width, height, made),
    );
    return runPixelPass(device, UNPREMULTIPLY, result, {});
  } finally {
    for (const picture of made) closePicture(device, picture);
    closePicture(device, source);
  }
};
