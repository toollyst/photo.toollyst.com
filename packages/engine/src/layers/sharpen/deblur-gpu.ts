import {
  type BlurShape,
  DEBLUR_FLOOR,
  DEBLUR_ROUNDS,
  deblurPlan,
  discRadius,
  discSpans,
  lineTaps,
} from '../../filters/deblur';
import { type GatherPass, runGatherPass } from '../../render/gpu/gather';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';

/*
 * Worker only. Smart Sharpen's Remove (Lens Blur, Motion Blur) on the GPU:
 * `filters/deblur.ts`'s `deblurCorrection` as passes, in floats. The
 * brightness (0–255, lifted by `DEBLUR_FLOOR`) is deconvolved by
 * Richardson–Lucy, each round two passes that blur by the same disc or
 * line the CPU does (the same rows of the disc, the same taps and
 * weights, edges held), and a blur larger than the CPU deconvolves at
 * full size is undone on the same smaller copy (each pixel the mean of
 * the area it covers) and read back between its pixels the same way.
 * What a pass holds: the estimate, the lifted brightness, and between
 * the two halves of a round, the ratio. Only floats' rounding differs
 * from the CPU's (its blurs sum in doubles).
 */

/** The blur's numbers for `BLUR`: a disc's rows' half widths, or a line's taps (offset x, y and four weights each). */
export function blurTable(shape: BlurShape): {
  values: { line: number; r: number; count: number; taps: number };
  table: Float32Array;
} {
  if (shape.kind === 'lens') {
    const r = discRadius(shape.radius);
    const { spans, count } = discSpans(r);
    return {
      values: { line: 0, r, count, taps: 0 },
      table: Float32Array.from(spans),
    };
  }
  const { taps, ix, iy, weights } = lineTaps(shape.length, shape.angle);
  const table = new Float32Array(taps * 6);
  for (let k = 0; k < taps; k++) {
    table[k * 6] = ix[k];
    table[k * 6 + 1] = iy[k];
    table.set(weights.subarray(k * 4, k * 4 + 4), k * 6 + 2);
  }
  return { values: { line: 1, r: 0, count: 0, taps }, table };
}

/** `blurred(p)`: input 0's red blurred by the disc or line (`blurTable`). */
const BLUR = /* wgsl */ `
fn blurred(p: vec2i) -> f32 {
  var sum = 0.0;
  if (values.line == 0.0) {
    let r = i32(values.r);
    for (var k = 0; k <= 2 * r; k++) {
      let s = i32(table[k]);
      let y = p.y + k - r;
      for (var dx = -s; dx <= s; dx++) { sum += load0(vec2i(p.x + dx, y)).r; }
    }
    return sum / values.count;
  }
  let taps = u32(values.taps);
  for (var k = 0u; k < taps; k++) {
    let o = k * 6u;
    let q = p + vec2i(i32(table[o]), i32(table[o + 1u]));
    sum += load0(q).r * table[o + 2u]
      + load0(q + vec2i(1, 0)).r * table[o + 3u]
      + load0(q + vec2i(0, 1)).r * table[o + 4u]
      + load0(q + vec2i(1, 1)).r * table[o + 5u];
  }
  return sum;
}
`;

const BLUR_VALUES = ['line', 'r', 'count', 'taps'] as const;

/**
 * The lifted brightness, twice (the estimate starts as it): each pixel's,
 * or (`shrunk`) the mean over the picture's pixels a pixel of the smaller
 * copy covers, as `shrink` cuts them.
 */
const START: GatherPass = {
  name: 'deblur start',
  inputs: 1,
  values: ['shrunk', 'width', 'height', 'floor'],
  code: /* wgsl */ `
fn light_at(p: vec2i) -> f32 {
  let c = load0(p);
  return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) * 255.0;
}
fn pixel(p: vec2i) -> vec4f {
  var v = 0.0;
  if (values.shrunk == 0.0) {
    v = light_at(p);
  } else {
    let size = vec2u(textureDimensions(output));
    let big = vec2u(u32(values.width), u32(values.height));
    let at = vec2u(p);
    let lo = (at * big) / size;
    let hi = max(lo + 1u, ((at + 1u) * big) / size);
    var sum = 0.0;
    for (var y = lo.y; y < hi.y; y++) {
      for (var x = lo.x; x < hi.x; x++) { sum += light_at(vec2i(vec2u(x, y))); }
    }
    v = sum / f32((hi.x - lo.x) * (hi.y - lo.y));
  }
  let lifted = v + values.floor;
  return vec4f(lifted, lifted, 0.0, 1.0);
}
`,
};

/** A round's first half: (estimate, lifted) → (lifted / its blurred estimate, estimate, lifted). */
const RATIO: GatherPass = {
  name: 'deblur ratio',
  inputs: 1,
  values: BLUR_VALUES,
  table: true,
  code: /* wgsl */ `
${BLUR}
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  return vec4f(c.g / max(1e-3, blurred(p)), c.r, c.g, 1.0);
}
`,
};

/** A round's second half: the estimate times its blurred ratio, kept in range → (estimate, lifted). */
const ESTIMATE: GatherPass = {
  name: 'deblur estimate',
  inputs: 1,
  values: [...BLUR_VALUES, 'floor'],
  table: true,
  code: /* wgsl */ `
${BLUR}
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  let e = min(255.0 + values.floor, max(values.floor, c.g * blurred(p)));
  return vec4f(e, c.b, 0.0, 1.0);
}
`,
};

/** The picture less the correction (estimate − lifted) / 255, at full size. */
const UNDONE: PixelPass = {
  name: 'deblur undone',
  values: [],
  pictures: ['state'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let s = textureLoad(state, here, 0);
  return vec4f(color.rgb - (s.r - s.g) / 255.0, color.a);
}
`,
};

/** The same with the correction read off the smaller copy between its pixels, as `grow` reads it. */
const UNDONE_GROWN: GatherPass = {
  name: 'deblur undone grown',
  inputs: 2,
  values: [],
  code: /* wgsl */ `
fn correction(x: i32, y: i32) -> f32 {
  let s = load1(vec2i(x, y));
  return s.r - s.g;
}
fn pixel(p: vec2i) -> vec4f {
  let big = vec2f(textureDimensions(output));
  let small = vec2i(textureDimensions(input1));
  let last = vec2f(small - 1);
  let at = clamp(((vec2f(p) + 0.5) * vec2f(small)) / big - 0.5, vec2f(0.0), last);
  let lo = vec2i(floor(at));
  let hi = min(small - 1, lo + 1);
  let f = at - vec2f(lo);
  let d = correction(lo.x, lo.y) * (1.0 - f.x) * (1.0 - f.y)
    + correction(hi.x, lo.y) * f.x * (1.0 - f.y)
    + correction(lo.x, hi.y) * (1.0 - f.x) * f.y
    + correction(hi.x, hi.y) * f.x * f.y;
  let c = load0(p);
  return vec4f(c.rgb - d / 255.0, c.a);
}
`,
};

/**
 * `input` less what deconvolving its brightness by `shape` adds (the
 * GPU's `deblurCorrection`), a new picture. `input` is left to the caller.
 */
export function deblurredPicture(
  device: GPUDevice,
  input: Picture,
  shape: BlurShape,
): Picture {
  const { width, height } = input;
  const plan = deblurPlan(width, height, shape);
  const w = plan?.w ?? width;
  const h = plan?.h ?? height;
  const { values, table } = blurTable(plan?.shape ?? shape);
  let state = runGatherPass(device, START, [input], w, h, {
    shrunk: plan ? 1 : 0,
    width,
    height,
    floor: DEBLUR_FLOOR,
  });
  for (let round = 0; round < DEBLUR_ROUNDS; round++) {
    const ratio = runGatherPass(device, RATIO, [state], w, h, values, table);
    closePicture(device, state);
    state = runGatherPass(
      device,
      ESTIMATE,
      [ratio],
      w,
      h,
      { ...values, floor: DEBLUR_FLOOR },
      table,
    );
    closePicture(device, ratio);
  }
  const out = plan
    ? runGatherPass(device, UNDONE_GROWN, [input, state], width, height)
    : runPixelPass(device, UNDONE, input, {}, { pictures: { state } });
  closePicture(device, state);
  return out;
}
