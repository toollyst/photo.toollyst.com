import { boxRadii } from '../../core/box-blur';
import {
  around,
  type BandInput,
  type BandKernel,
  type Grid,
  MOST_INPUTS,
  type Noted,
  notedOn,
  type Pile,
  type Rows,
  sameInput,
} from '../../render/gpu/bands';
import { isSoftwareDevice } from '../../render/gpu/device';
import { BUFFER } from '../../render/gpu/flags';
import { pyramidBlendOn } from '../../render/gpu/pyramid';
import type { Warp } from '../../stack/align';
import {
  ROW_FLOATS,
  rowsAround,
  warpRead,
  warpTable,
} from '../../stack/band-rows';
import { BLENDED_AT_ONCE } from '../../stack/budget';
import { focusRadius } from '../../stack/merge';

/*
 * Worker only. Merge photos on the GPU (`stack/merge.ts`'s solvers, pass
 * by pass: `render/gpu/bands.ts`, so the same pixels whole or a band at
 * a time): each shot lined up by its warp (`warpRows`, read where each
 * row's table says: `stack/band-rows.ts`), exposure fusion and focus
 * stacking by their weights blended in pyramids (`render/gpu/pyramid.ts`),
 * and the per-pixel modes over the shots that cover each pixel. The
 * same arithmetic in floats; the warps are found on small copies first
 * (`gpu.ts`).
 */

/**
 * A shot of another size than the result, sized only when it is used:
 * whole (`whole`, a grid `Rows.close` lets go) for one shot at a time, or
 * a band of its rows (`rows`, both in, let go by `done`) where every
 * shot's rows of a band are read at once (the median).
 */
export type ShotSizing = {
  whole(): Grid;
  rows(top: number, bottom: number): { texture: GPUTexture; done(): void };
};

/**
 * A shot to merge: at the size of the result, or sized to it when it is
 * used (`ShotSizing`); lined up by `warp` (null: as it is, covering
 * everywhere), or by the warp it will be once found.
 */
export type GpuShot = {
  image: Grid | ShotSizing;
  warp: Warp | null | Promise<Warp | null>;
};

/**
 * Shot k's pixel (`x`, `y`) lined up (`warpRows`): its four pixels round
 * the place its row of `table` says (a shot's own table holds it alone,
 * as shot 0; a group's, its shots in turn), mixed; alpha 1 where it covers, all
 * 0 where it does not. The place is held to the picture (a float may
 * round just past its edge where the doubles are on it).
 */
const SHOT_AT = /* wgsl */ `
fn shot_at(t: texture_2d<f32>, s: vec4i, k: i32, x: i32, y: i32) -> vec4f {
  let o = u32(k * band.size.y + y) * ${ROW_FLOATS}u;
  if (x < i32(table[o]) || x >= i32(table[o + 1u])) { return vec4f(0.0); }
  let u = table[o + 4u] + table[o + 6u] * f32(x);
  let v = table[o + 5u] + table[o + 7u] * f32(x);
  let fu = floor(u);
  let fv = floor(v);
  var x0 = i32(table[o + 2u]) + x + i32(fu);
  var y0 = i32(table[o + 3u]) + i32(fv);
  var tx = u - fu;
  var ty = v - fv;
  if (x0 < 0) { x0 = 0; tx = 0.0; }
  if (x0 > s.x - 1) { x0 = s.x - 1; tx = 0.0; }
  if (y0 < 0) { y0 = 0; ty = 0.0; }
  if (y0 > s.y - 1) { y0 = s.y - 1; ty = 0.0; }
  let x1 = min(s.x - 1, x0 + 1);
  let y1 = min(s.y - 1, y0 + 1);
  let a = textureLoad(t, vec2i(x0, y0 - s.z), 0).rgb;
  let b = textureLoad(t, vec2i(x1, y0 - s.z), 0).rgb;
  let d = textureLoad(t, vec2i(x0, y1 - s.z), 0).rgb;
  let e = textureLoad(t, vec2i(x1, y1 - s.z), 0).rgb;
  let upper = a + (b - a) * tx;
  return vec4f(upper + (d + (e - d) * tx - upper) * ty, 1.0);
}
`;

/** A shot (in0) lined up: shot `band_value(0)` of the table. */
const WARP: BandKernel = {
  name: 'line up',
  inputs: 1,
  output: 4,
  table: true,
  code: /* wgsl */ `
${SHOT_AT}
fn pixel(x: i32, y: i32) -> vec4f {
  return shot_at(in0, band.inputs[0], i32(band_value(0u)), x, y);
}
`,
};

/**
 * Shot `k` of the table (`t`, as bound at `s`) lined up at a pixel, edges
 * held: what a pass over it lined up would load there, read straight from
 * the shot; and its gray (`grayOf`).
 */
const LINED = /* wgsl */ `
${SHOT_AT}
fn lined(t: texture_2d<f32>, s: vec4i, k: i32, x: i32, y: i32) -> vec4f {
  return shot_at(t, s, k, clamp(x, 0, band.size.x - 1), clamp(y, 0, band.size.y - 1));
}
fn gray_of(c: vec4f) -> f32 {
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}
`;

/** |Laplacian| (`contrastRows`) of the gray of shot `k` of the table (`t`, as bound at `s`) lined up at a pixel whose own is `own`. */
const CONTRAST_LINED = /* wgsl */ `
fn contrast_lined(t: texture_2d<f32>, s: vec4i, k: i32, x: i32, y: i32, own: f32) -> f32 {
  return abs(4.0 * own
    - gray_of(lined(t, s, k, x + 1, y)) - gray_of(lined(t, s, k, x - 1, y))
    - gray_of(lined(t, s, k, x, y + 1)) - gray_of(lined(t, s, k, x, y - 1)));
}
`;

/** Pixels a side a workgroup of a pass over the shots lined up works out. */
const TILE = 16;
/** Its pixels and one round them, each shot's lined up once. */
const HELD = (TILE + 2) * (TILE + 2);

/**
 * A pass whose pixels read each shot lined up at themselves and the four
 * round them: a workgroup's pixels and one round them lined up once each
 * into its memory (`held`: `fill(i, x, y)` puts pixel (`x`, `y`) at `i`),
 * then each pixel's `pixel(x, y, i)` from there, `i` its place held
 * (`i ± 1` across, `i ± ${TILE + 2}` down); with `notes`, each tells its
 * own colors lined up.
 */
const heldMain = (fill: string, notes: boolean) => /* wgsl */ `
@compute @workgroup_size(${TILE}, ${TILE})
fn main(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_id) local: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  let left = i32(group.x) * ${TILE};
  let first = band.size.z + i32(group.y) * ${TILE};
  for (var i = i32(index); i < ${HELD}; i += ${TILE * TILE}) {
    ${fill}(i, left - 1 + i % ${TILE + 2}, first - 1 + i / ${TILE + 2});
  }
  workgroupBarrier();
  let x = left + i32(local.x);
  let y = first + i32(local.y);
  let i = (i32(local.y) + 1) * ${TILE + 2} + i32(local.x) + 1;
  if (x < band.size.x && y < band.size.w) {
    textureStore(written, vec2i(x, y - band.size.z), pixel(x, y, i));
  }
  ${notes ? 'gather_notes(index);' : ''}
}
`;

/** |Laplacian| (`contrastRows`) of the grays held round `i` in `g`. */
const CONTRAST_HELD = (g: string) =>
  `abs(4.0 * ${g}[i] - ${g}[i + 1] - ${g}[i - 1] - ${g}[i + ${TILE + 2}] - ${g}[i - ${TILE + 2}])`;

/**
 * What a weight pass makes of each pixel's weight `w` of the shot lined
 * up `c`: the weight (`weight`); the total so far (the last input) plus
 * it (`added`); or the shot lined up with, in alpha, the weight over the
 * total (the last input), one over the shots (`band_value(count)`) where
 * there is none (`normal`: what the pyramid blends). No weight is written
 * between the passes.
 */
type Weighing = 'weight' | 'added' | 'normal';

function weighing(how: Weighing, total: number, count: number) {
  const sum = `load(in${total}, band.inputs[${total}], x, y).r`;
  return {
    inputs: how === 'weight' ? 0 : 1,
    output: how === 'normal' ? (4 as const) : (1 as const),
    value:
      how === 'weight'
        ? 'vec4f(w, 0.0, 0.0, 0.0)'
        : how === 'added'
          ? `vec4f(${sum} + w, 0.0, 0.0, 0.0)`
          : `vec4f(c.rgb, select(1.0 / band_value(${count}u), w / ${sum}, ${sum} > 0.0))`,
  };
}

/** How well exposed a channel is (`exposureWeight`). */
const WELL = /* wgsl */ `
fn well(v: f32) -> f32 {
  let d = v - 0.5;
  return exp(-(d * d) / (2.0 * 0.2 * 0.2));
}
`;

/**
 * Each pixel's weight in exposure fusion (`exposureWeight`) of the shot
 * (in0, shot `band_value(0)` of the table) lined up, 0 where it does not
 * cover, made as `how` says (the total in1); its colors lined up noted
 * (the blend keeps within them).
 */
function fusionWeightOf(how: Weighing): BandKernel {
  const { inputs, output, value } = weighing(how, 1, 1);
  /** The pixel's weight by its color `c` and its contrast, then what `how` makes of it. */
  const weighed = (contrast: string) => /* wgsl */ `
  note(c.rgb);
  var w = 0.0;
  if (c.a > 0.5) {
    let mean = (c.r + c.g + c.b) / 3.0;
    let d = c.rgb - vec3f(mean);
    let saturation = sqrt((d.r * d.r + d.g * d.g + d.b * d.b) / 3.0);
    w = (${contrast} + 1e-3) * (saturation + 1e-3) * well(c.r) * well(c.g) * well(c.b) + 1e-12;
  }
  return ${value};`;
  return {
    name: `fusion weight${how === 'weight' ? '' : ` ${how}`}`,
    inputs: 1 + inputs,
    output,
    table: true,
    notes: true,
    group: { width: TILE, height: TILE },
    code: /* wgsl */ `
${LINED}
var<workgroup> held: array<vec4f, ${HELD}>;
var<workgroup> grays: array<f32, ${HELD}>;
fn fill(i: i32, x: i32, y: i32) {
  let c = lined(in0, band.inputs[0], i32(band_value(0u)), x, y);
  held[i] = c;
  grays[i] = gray_of(c);
}
${WELL}
fn pixel(x: i32, y: i32, i: i32) -> vec4f {
  let c = held[i];${weighed(CONTRAST_HELD('grays'))}
}
${heldMain('fill', true)}
`,
    direct: /* wgsl */ `
${LINED}
${CONTRAST_LINED}
${WELL}
fn pixel(x: i32, y: i32) -> vec4f {
  let k = i32(band_value(0u));
  let c = lined(in0, band.inputs[0], k, x, y);${weighed('contrast_lined(in0, band.inputs[0], k, x, y, gray_of(c))')}
}
`,
  };
}

/** Each pixel's |Laplacian| of the gray of `count` shots (in0…, shot `band_value(i)` of the table) lined up, a channel each. */
function contrastOf(count: number): BandKernel {
  const shots = Array.from({ length: count }, (_, i) => i);
  return {
    name: `contrast ${count}`,
    inputs: count,
    output: 4,
    table: true,
    group: { width: TILE, height: TILE },
    code: /* wgsl */ `
${LINED}
${shots.map((n) => `var<workgroup> grays${n}: array<f32, ${HELD}>;`).join('\n')}
fn fill(i: i32, x: i32, y: i32) {
${shots
  .map(
    (n) =>
      `  grays${n}[i] = gray_of(lined(in${n}, band.inputs[${n}], i32(band_value(${n}u)), x, y));`,
  )
  .join('\n')}
}
fn pixel(x: i32, y: i32, i: i32) -> vec4f {
  return vec4f(${[0, 1, 2, 3].map((n) => (n < count ? CONTRAST_HELD(`grays${n}`) : '0.0')).join(', ')});
}
${heldMain('fill', false)}
`,
    direct: /* wgsl */ `
${LINED}
${CONTRAST_LINED}
fn contrast_of(t: texture_2d<f32>, s: vec4i, i: u32, x: i32, y: i32) -> f32 {
  let k = i32(band_value(i));
  return contrast_lined(t, s, k, x, y, gray_of(lined(t, s, k, x, y)));
}
fn pixel(x: i32, y: i32) -> vec4f {
  return vec4f(${[0, 1, 2, 3].map((n) => (n < count ? `contrast_of(in${n}, band.inputs[${n}], ${n}u, x, y)` : '0.0')).join(', ')});
}
`,
  };
}

/** Pixels a thread of a box pass runs along. */
const RUN = 16;
/** Threads a workgroup of a box pass, side by side. */
const BOX_THREADS = 64;

/**
 * One box of `boxBlur` of each channel (radius `band_value(1)`, times
 * `band_value(0)`), across or down, edges held: a thread a run of `RUN`
 * pixels along it, starting where runs start in the whole picture (every
 * `RUN`th), its sum of the box at the first and then moved along, the
 * pixel the box takes in added and the one it leaves taken off, as
 * `boxDown` does. A thread down is a column, side by side; across, a
 * row, one above the other.
 */
const boxOf = (down: boolean): BandKernel => ({
  name: `box ${down ? 'down' : 'across'}`,
  inputs: 1,
  output: 4,
  group: down
    ? { width: BOX_THREADS, height: RUN, aligned: true }
    : { width: RUN, height: BOX_THREADS },
  code: /* wgsl */ `
fn at(x: i32, y: i32, k: i32) -> vec4f {
  return load(in0, band.inputs[0], ${down ? 'x, y + k' : 'x + k, y'});
}
@compute @workgroup_size(${BOX_THREADS})
fn main(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  let r = i32(band_value(1u));
  let scale = band_value(0u);
  ${
    down
      ? `let x = i32(group.x) * ${BOX_THREADS} + i32(index);
  let start = (band.size.z / ${RUN}) * ${RUN} + i32(group.y) * ${RUN};
  if (x >= band.size.x) { return; }
  var y = start;`
      : `let y = band.size.z + i32(group.y) * ${BOX_THREADS} + i32(index);
  let start = i32(group.x) * ${RUN};
  if (y >= band.size.w) { return; }
  var x = start;`
  }
  var sum = vec4f(0.0);
  for (var k = -r; k <= r; k++) { sum = sum + at(x, y, k); }
  let end = min(start + ${RUN}, ${down ? 'band.size.w' : 'band.size.x'});
  loop {
    ${
      down
        ? 'if (y >= band.size.z) { textureStore(written, vec2i(x, y - band.size.z), sum * scale); }'
        : 'textureStore(written, vec2i(x, y - band.size.z), sum * scale);'
    }
    ${down ? 'y' : 'x'} = ${down ? 'y' : 'x'} + 1;
    if (${down ? 'y' : 'x'} >= end) { break; }
    sum = sum + (at(x, y, r) - at(x, y, -r - 1));
  }
}
`,
});

/** Pixels along a workgroup of the fused box passes works out (`boxesOf`). */
const SPAN = 256;
/** Its threads. */
const SPAN_THREADS = 256;
/**
 * The farthest the fused box passes reach (the radii together): what a
 * workgroup holds of its line, twice over, is within the 16 KB WebGPU
 * gives every device. Farther (a short side past about 13 000 pixels),
 * a pass a box (`boxOf`).
 */
const FUSED_REACH = 128;

/**
 * All of `radii`'s boxes of `boxBlur` of each channel, across or down,
 * edges held, in one pass: a workgroup's run of `SPAN` pixels along a line
 * and the radii's reach either side read once into its memory (held at
 * the edges), each box worked out from the last there, as far out as the
 * boxes after it read (where a box past the edge reads, it reads the
 * edge's, as `boxBlur` does), its sum of the box's pixels times its scale
 * (`band_value(k)`). Across or down first, the same blur (each box a
 * line's alone); its sums whole, not run along.
 */
function boxesOf(down: boolean, radii: number[]): BandKernel {
  const reach = radii.reduce((sum, r) => sum + r, 0);
  const held = SPAN + 2 * reach;
  let left = reach;
  const boxes = radii.map((r, k) => {
    const from = k % 2 ? 'b' : 'a';
    const to = k % 2 ? 'a' : 'b';
    const after = left - r;
    const code = /* wgsl */ `
  for (var i = i32(index); i < ${SPAN + 2 * after}; i += ${SPAN_THREADS}) {
    let c = clamp(start - ${after} + i, 0, length - 1) - (start - ${left});
    var sum = vec4f(0.0);
    for (var j = -${r}; j <= ${r}; j++) { sum = sum + ${from}[c + j]; }
    ${to}[i] = sum * band_value(${k}u);
  }
  workgroupBarrier();`;
    left = after;
    return code;
  });
  const last = radii.length % 2 ? 'b' : 'a';
  return {
    name: `boxes ${down ? 'down' : 'across'} ${radii.join(' ')}`,
    inputs: 1,
    output: 4,
    group: down ? { width: 1, height: SPAN } : { width: SPAN, height: 1 },
    code: /* wgsl */ `
var<workgroup> a: array<vec4f, ${held}>;
var<workgroup> b: array<vec4f, ${held}>;
@compute @workgroup_size(${SPAN_THREADS})
fn main(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  ${
    down
      ? `let x = i32(group.x);
  let length = band.size.y;
  let start = band.size.z + i32(group.y) * ${SPAN};
  let end = band.size.w;`
      : `let y = band.size.z + i32(group.y);
  let length = band.size.x;
  let start = i32(group.x) * ${SPAN};
  let end = band.size.x;`
  }
  for (var i = i32(index); i < ${held}; i += ${SPAN_THREADS}) {
    let at = clamp(start - ${reach} + i, 0, length - 1);
    a[i] = load(in0, band.inputs[0], ${down ? 'x, at' : 'at, y'});
  }
  workgroupBarrier();
${boxes.join('\n')}
  for (var i = i32(index); i < ${SPAN}; i += ${SPAN_THREADS}) {
    let at = start + i;
    if (at < end) {
      textureStore(written, vec2i(${down ? 'x, at - band.size.z' : 'at, y - band.size.z'}), ${last}[i]);
    }
  }
}
`,
  };
}

/**
 * One box of `boxesOf` in a pass of its own, each pixel's sum whole: the
 * same floats, holding nothing a workgroup shares (for the software
 * adapter, as `BandKernel.direct`). Radius `band_value(1)`, times
 * `band_value(0)`.
 */
const boxAlone = (down: boolean): BandKernel => ({
  name: `box alone ${down ? 'down' : 'across'}`,
  inputs: 1,
  output: 4,
  code: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  let r = i32(band_value(1u));
  var sum = vec4f(0.0);
  for (var j = -r; j <= r; j++) {
    sum = sum + load(in0, band.inputs[0], ${down ? 'x, y + j' : 'x + j, y'});
  }
  return sum * band_value(0u);
}
`,
});

/** The rows a box pass down (`radius`) reads for rows `from`–`to`: its runs' whole, and `radius` round them. */
const boxReads =
  (height: number, radius: number) => (from: number, to: number) =>
    rowsAround(
      height,
      radius,
      Math.floor(from / RUN) * RUN,
      Math.min(height, Math.ceil(to / RUN) * RUN),
    );

/**
 * Each pixel's weight in focus stacking (`focusWeight` of in0's channel
 * `band_value(1)`), 0 where shot `band_value(0)` lined up does not cover,
 * made as `how` says (the total the last input). Only the weight over
 * the total reads the shot (in1): it goes with its colors lined up, which
 * it notes (the blend keeps within them); the others need only where it
 * covers, which its table says (`shot_at` reads nothing there).
 */
function focusWeightOf(how: Weighing): BandKernel {
  const normal = how === 'normal';
  const { inputs, output, value } = weighing(how, normal ? 2 : 1, 2);
  return {
    name: `focus weight${how === 'weight' ? '' : ` ${how}`}`,
    inputs: (normal ? 2 : 1) + inputs,
    output,
    table: true,
    notes: normal,
    code: /* wgsl */ `
${normal ? SHOT_AT : ''}
fn pixel(x: i32, y: i32) -> vec4f {
  ${
    normal
      ? `let c = shot_at(in1, band.inputs[1], i32(band_value(0u)), x, y);
  note(c.rgb);
  let covers = c.a > 0.5;`
      : `let o = u32(i32(band_value(0u)) * band.size.y + y) * ${ROW_FLOATS}u;
  let covers = x >= i32(table[o]) && x < i32(table[o + 1u]);`
  }
  var w = 0.0;
  if (covers) {
    let s = load(in0, band.inputs[0], x, y)[i32(band_value(1u))] * 100.0 + 1e-6;
    let s2 = s * s;
    w = s2 * s2;
  }
  return ${value};
}
`,
  };
}

/**
 * The weights in focus stacking (`focusWeightOf`) of `count` shots, shot
 * `band_value(i)` of the tables and channel i of in0, 0 where it does
 * not cover, added in turn: to the total so far (in1), but for the
 * first (`made`: the first weight, the rest added to it). The same sums
 * as a pass a shot.
 */
function focusWeightsOf(count: number, made: boolean): BandKernel {
  const shots = Array.from({ length: count }, (_, i) => i);
  const sums = shots
    .map((i) =>
      i === 0 && made
        ? '  var sum = w0;'
        : `  ${i === 0 ? 'var sum = load(in1, band.inputs[1], x, y).r + w0' : `sum = sum + w${i}`};`,
    )
    .join('\n');
  return {
    name: `focus weights ${count}${made ? '' : ' added'}`,
    inputs: made ? 1 : 2,
    output: 1,
    table: true,
    code: /* wgsl */ `
fn weight(sharp: vec4f, i: u32, x: i32, y: i32) -> f32 {
  let o = u32(i32(band_value(i)) * band.size.y + y) * ${ROW_FLOATS}u;
  if (x < i32(table[o]) || x >= i32(table[o + 1u])) { return 0.0; }
  let s = sharp[i] * 100.0 + 1e-6;
  let s2 = s * s;
  return s2 * s2;
}
fn pixel(x: i32, y: i32) -> vec4f {
  let sharp = load(in0, band.inputs[0], x, y);
${shots.map((i) => `  let w${i} = weight(sharp, ${i}u, x, y);`).join('\n')}
${sums}
  return vec4f(sum, 0.0, 0.0, 0.0);
}
`,
  };
}

/**
 * The median of each channel of the pile's colors that cover the pixel,
 * by their bits in the floats' order (`ordered_of`), 8 at a time from the
 * top: each round reads every shot once and counts, for all three
 * channels at once, the values that share what is found so far by their
 * next 8 bits (256 counts a channel, whatever the shots' number), down to
 * the lower middle one; for an even count one more read finds the upper
 * middle one (the lower one again when more share it, else the least
 * above it). The very values sorting finds.
 */
const RADIX = (count: number) => /* wgsl */ `
fn ordered_of(v: f32) -> u32 {
  let b = bitcast<u32>(v);
  return select(b ^ 0x80000000u, ~b, (b & 0x80000000u) != 0u);
}
fn float_of(o: u32) -> f32 {
  return bitcast<f32>(select(~o, o ^ 0x80000000u, (o & 0x80000000u) != 0u));
}
fn medians(x: i32, y: i32) -> vec3f {
  var n = 0u;
  var rank = 0u;
  var found = vec3u(0u);
  var mask = 0u;
  var left = vec3u(0u);
  var counts: array<vec3u, 256>;
  for (var shift = 24; shift >= 0; shift -= 8) {
    for (var d = 0; d < 256; d++) { counts[d] = vec3u(0u); }
    for (var k = 0; k < ${count}; k++) {
      let c = pile_load(k, x, y);
      if (c.a <= 0.5) { continue; }
      if (shift == 24) { n += 1u; }
      for (var ch = 0; ch < 3; ch++) {
        let o = ordered_of(c[ch]);
        if ((o & mask) == found[ch]) {
          counts[(o >> u32(shift)) & 255u][ch] += 1u;
        }
      }
    }
    if (shift == 24) {
      if (n == 0u) { return vec3f(0.0); }
      rank = select(n / 2u, n / 2u - 1u, n % 2u == 0u);
      left = vec3u(rank);
    }
    for (var ch = 0; ch < 3; ch++) {
      var d = 0u;
      loop {
        if (left[ch] < counts[d][ch]) { break; }
        left[ch] -= counts[d][ch];
        d += 1u;
      }
      found[ch] |= d << u32(shift);
    }
    mask |= 255u << u32(shift);
  }
  let lower = vec3f(float_of(found.x), float_of(found.y), float_of(found.z));
  if (n % 2u == 1u) { return lower; }
  var within = vec3u(0u);
  var above = vec3u(0xffffffffu);
  for (var k = 0; k < ${count}; k++) {
    let c = pile_load(k, x, y);
    if (c.a <= 0.5) { continue; }
    for (var ch = 0; ch < 3; ch++) {
      let o = ordered_of(c[ch]);
      if (o <= found[ch]) { within[ch] += 1u; } else { above[ch] = min(above[ch], o); }
    }
  }
  let upper = select(above, found, within >= vec3u(rank + 2u));
  return (lower + vec3f(float_of(upper.x), float_of(upper.y), float_of(upper.z))) / 2.0;
}
`;

/** The most shots whose median a pixel sorts by a network in its registers (`networkMedian`). */
const NETWORK = 32;

/**
 * Batcher's odd–even merge sort of `count` values: the pairs to put in
 * order, one after another, the lesser first. Made for the power of two
 * at or past `count`, those past it left out (they hold the most, and
 * stay where they are).
 */
export function sortingNetwork(count: number): [number, number][] {
  let size = 1;
  while (size < count) size *= 2;
  const pairs: [number, number][] = [];
  for (let p = 1; p < size; p *= 2) {
    for (let k = p; k >= 1; k = Math.floor(k / 2)) {
      for (let j = k % p; j <= size - 1 - k; j += 2 * k) {
        for (let i = 0; i <= Math.min(k - 1, size - j - k - 1); i++) {
          const a = i + j;
          const b = i + j + k;
          if (
            Math.floor(a / (p * 2)) === Math.floor(b / (p * 2)) &&
            b < count
          ) {
            pairs.push([a, b]);
          }
        }
      }
    }
  }
  return pairs;
}

/**
 * The median of each channel of a pixel's `count` shots that cover it,
 * as sorting them finds, by a sorting network (`sortingNetwork`) of its
 * colors held in registers, the three channels at once: a shot that does
 * not cover holds the greatest float, so those that do come first; then
 * the middle one, or the mean of the middle two, of those.
 */
function networkMedian(
  count: number,
  shot: (k: number) => string = (k) => `pile_load(${k}, x, y)`,
): string {
  const shots = Array.from({ length: count }, (_, k) => k);
  return /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  var n = 0u;
${shots
  .map(
    (k) => `  let c${k} = ${shot(k)};
  var v${k} = select(vec3f(0x1.fffffep+127f), c${k}.rgb, c${k}.a > 0.5);
  n += select(0u, 1u, c${k}.a > 0.5);`,
  )
  .join('\n')}
${sortingNetwork(count)
  .map(
    ([a, b]) =>
      `  { let t = min(v${a}, v${b}); v${b} = max(v${a}, v${b}); v${a} = t; }`,
  )
  .join('\n')}
  let middle = n / 2u;
  let below = select(middle, middle - 1u, n % 2u == 0u && middle > 0u);
  var lower = v0;
  var upper = v0;
${shots
  .map(
    (k) => `  lower = select(lower, v${k}, below == ${k}u);
  upper = select(upper, v${k}, middle == ${k}u);`,
  )
  .join('\n')}
  if (n % 2u == 1u) { return vec4f(upper, 1.0); }
  return vec4f((lower + upper) / 2.0, 1.0);
}
`;
}

/**
 * Each pixel's median of `count` shots (at most `MOST_INPUTS`, each at
 * the result's size, in0…) lined up as it reads them (shot k of the
 * table, `shot_at`), by the network (`networkMedian`): what the pile
 * would hold of them, read straight from them in one pass.
 */
function medianLinedOf(count: number): BandKernel {
  return {
    name: `stack median ${count} lined`,
    inputs: count,
    output: 4,
    table: true,
    code: /* wgsl */ `
${SHOT_AT}
${networkMedian(count, (k) => `shot_at(in${k}, band.inputs[${k}], ${k}, x, y)`)}`,
  };
}

/** Threads a workgroup of the shared median (`sharedMedianOf`). */
const SHARED_THREADS = 64;

/** The workgroup memory every device has (WebGPU's least `maxComputeWorkgroupStorageSize`). */
const SHARED_BYTES = 16384;

/**
 * The pixels a workgroup of the shared median takes for `count` shots:
 * the most (a power of two, at most 16) whose shots' values, and the
 * counts and finds of each channel, fit in workgroup memory (each of its
 * arrays taking whole 16 bytes); 0 when not even one does.
 */
export function sharedPixels(count: number): number {
  const held = (bytes: number) => Math.ceil(bytes / 16) * 16;
  for (let pixels = 16; pixels >= 1; pixels /= 2) {
    const bytes =
      held(pixels * 3 * count * 4) +
      held(pixels * 4) +
      held(pixels * 3 * 16 * 4) +
      4 * held(pixels * 3 * 4);
    if (bytes <= SHARED_BYTES) return pixels;
  }
  return 0;
}

/**
 * The median of each channel of the pile's colors that cover the pixel,
 * by their bits in the floats' order (`ordered_of`, as `RADIX`), worked
 * out by a workgroup together: each pixel's shots read once, `threads` a
 * pixel, into workgroup memory (those that cover only, in any order),
 * then 4 bits at a time from the top the values that share what is found
 * so far counted by their next 4 bits (all three channels at once), down
 * to the lower middle one; for an even count one more look finds the
 * upper middle one (the lower one again when more share it, else the
 * least above it). The very values `RADIX` finds, the pile read once.
 */
const SHARED = (count: number, pixels: number) => {
  const threads = SHARED_THREADS / pixels;
  return /* wgsl */ `
const P = ${pixels}u;
const T = ${threads}u;
const N = ${count}u;
var<workgroup> keys: array<u32, ${pixels * 3 * count}>;
var<workgroup> sizes: array<atomic<u32>, ${pixels}>;
var<workgroup> bins: array<atomic<u32>, ${pixels * 3 * 16}>;
var<workgroup> found: array<u32, ${pixels * 3}>;
var<workgroup> left: array<u32, ${pixels * 3}>;
var<workgroup> within: array<atomic<u32>, ${pixels * 3}>;
var<workgroup> above: array<atomic<u32>, ${pixels * 3}>;
fn ordered_of(v: f32) -> u32 {
  let b = bitcast<u32>(v);
  return select(b ^ 0x80000000u, ~b, (b & 0x80000000u) != 0u);
}
fn float_of(o: u32) -> f32 {
  return bitcast<f32>(select(~o, o ^ 0x80000000u, (o & 0x80000000u) != 0u));
}
@compute @workgroup_size(${SHARED_THREADS})
fn main(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  let p = index / T;
  let t = index % T;
  let x = i32(group.x * P + p);
  let y = band.size.z + i32(group.y);
  let inside = x < band.size.x && y < band.size.w;
  if (t == 0u) { atomicStore(&sizes[p], 0u); }
  if (t < 3u) {
    found[p * 3u + t] = 0u;
    atomicStore(&within[p * 3u + t], 0u);
    atomicStore(&above[p * 3u + t], 0xffffffffu);
  }
  workgroupBarrier();
  if (inside) {
    for (var k = t; k < N; k += T) {
      let c = pile_load(i32(k), x, y);
      if (c.a > 0.5) {
        let at = p * 3u * N + atomicAdd(&sizes[p], 1u);
        keys[at] = ordered_of(c.r);
        keys[at + N] = ordered_of(c.g);
        keys[at + 2u * N] = ordered_of(c.b);
      }
    }
  }
  workgroupBarrier();
  let n = atomicLoad(&sizes[p]);
  let rank = select(n / 2u, max(n / 2u, 1u) - 1u, n % 2u == 0u);
  if (t < 3u) { left[p * 3u + t] = rank; }
  var mask = 0u;
  for (var round = 0u; round < 8u; round++) {
    let shift = 28u - 4u * round;
    for (var b = index; b < P * 48u; b += ${SHARED_THREADS}u) { atomicStore(&bins[b], 0u); }
    workgroupBarrier();
    for (var ch = 0u; ch < 3u; ch++) {
      let i = p * 3u + ch;
      let prefix = found[i];
      for (var s = t; s < n; s += T) {
        let o = keys[i * N + s];
        if ((o & mask) == prefix) { atomicAdd(&bins[i * 16u + ((o >> shift) & 15u)], 1u); }
      }
    }
    workgroupBarrier();
    if (t < 3u && n > 0u) {
      let i = p * 3u + t;
      var l = left[i];
      var d = 0u;
      loop {
        let counted = atomicLoad(&bins[i * 16u + d]);
        if (l < counted) { break; }
        l -= counted;
        d += 1u;
      }
      left[i] = l;
      found[i] |= d << shift;
    }
    mask |= 15u << shift;
    workgroupBarrier();
  }
  if (n % 2u == 0u) {
    for (var ch = 0u; ch < 3u; ch++) {
      let i = p * 3u + ch;
      let lower = found[i];
      var mine = 0u;
      var least = 0xffffffffu;
      for (var s = t; s < n; s += T) {
        let o = keys[i * N + s];
        if (o <= lower) { mine++; } else { least = min(least, o); }
      }
      atomicAdd(&within[i], mine);
      atomicMin(&above[i], least);
    }
  }
  workgroupBarrier();
  if (t == 0u && inside) {
    var median = vec3f(0.0);
    if (n > 0u) {
      let i = p * 3u;
      let found3 = vec3u(found[i], found[i + 1u], found[i + 2u]);
      let lower = vec3f(float_of(found3.x), float_of(found3.y), float_of(found3.z));
      median = lower;
      if (n % 2u == 0u) {
        let counted = vec3u(atomicLoad(&within[i]), atomicLoad(&within[i + 1u]), atomicLoad(&within[i + 2u]));
        let least = vec3u(atomicLoad(&above[i]), atomicLoad(&above[i + 1u]), atomicLoad(&above[i + 2u]));
        let upper = select(least, found3, counted >= vec3u(rank + 2u));
        median = (lower + vec3f(float_of(upper.x), float_of(upper.y), float_of(upper.z))) / 2.0;
      }
    }
    textureStore(written, vec2i(x, y - band.size.z), vec4f(median, 1.0));
  }
}
`;
};

/**
 * Each pixel's median of the shots that cover it (`stackPixels`), read
 * from a pile of `count` shots lined up (`pile_load`): by the network
 * (`networkMedian`), by bits together in a workgroup (`SHARED`) or, past
 * what its memory holds, a pixel alone (`RADIX`), the same values each way.
 */
function medianOf(count: number): BandKernel {
  const pixels = count > NETWORK ? sharedPixels(count) : 0;
  if (pixels) {
    return {
      name: `stack median ${count} shared ${pixels}`,
      inputs: 0,
      output: 4,
      pile: true,
      group: { width: pixels, height: 1 },
      code: SHARED(count, pixels),
    };
  }
  return {
    name: `stack median ${count}${count > NETWORK ? ' by bits' : ''}`,
    inputs: 0,
    output: 4,
    pile: true,
    code:
      count <= NETWORK
        ? networkMedian(count)
        : /* wgsl */ `
${RADIX(count)}
fn pixel(x: i32, y: i32) -> vec4f {
  return vec4f(medians(x, y), 1.0);
}
`,
  };
}

/** How the per-pixel modes keep a shot that covers (`acc`: the stack so far, its count in alpha). */
const KEEP: Record<string, string> = {
  mean: 'acc.rgb + c.rgb',
  lighten: 'select(max(acc.rgb, c.rgb), c.rgb, acc.a == 0.0)',
  darken: 'select(min(acc.rgb, c.rgb), c.rgb, acc.a == 0.0)',
};

/**
 * A shot (the last input, its own table) lined up added to the stack so
 * far (in0, but for the first shot): `stackPixels`' sum, lightest or
 * darkest of the shots that cover each pixel, in the shots' order, and
 * their count in alpha.
 */
function stackedOf(mode: string, first: boolean): BandKernel {
  const keep = KEEP[mode];
  if (!keep) throw new Error(`Merge photos has no mode "${mode}".`);
  const shot = first ? 0 : 1;
  return {
    name: `stack ${mode}${first ? ' first' : ''}`,
    inputs: shot + 1,
    output: 4,
    table: true,
    code: /* wgsl */ `
${SHOT_AT}
fn pixel(x: i32, y: i32) -> vec4f {
  let acc = ${first ? 'vec4f(0.0)' : 'load(in0, band.inputs[0], x, y)'};
  let c = shot_at(in${shot}, band.inputs[${shot}], 0, x, y);
  if (c.a <= 0.5) { return acc; }
  return vec4f(${keep}, acc.a + 1.0);
}
`,
  };
}

/** The stack (in0) as it comes out, opaque: the mean its sum over its count, the lightest and darkest as they are. */
function stackedOut(mode: string): BandKernel {
  return {
    name: `stack ${mode} out`,
    inputs: 1,
    output: 4,
    code: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  let acc = load(in0, band.inputs[0], x, y);
  return vec4f(${mode === 'mean' ? 'acc.rgb / acc.a' : 'acc.rgb'}, 1.0);
}
`,
  };
}

/** How many shots focus stacking works out the sharpness of at once, a channel each. */
const AT_ONCE = 4;

/** A shot's warp, found: the floats its rows are read by (`warpRead`) and its table on the GPU. */
type Table = { found: Warp | null; floats: Float32Array; buffer: GPUBuffer };

/** A shot (`image`, at the result's size) and its table, as a pass over it lined up reads it. */
type Lined = { image: Grid; table: Table };

/**
 * The group's (at most `AT_ONCE`) sharpness in focus stacking, read lined
 * up straight from the shots (their tables together, `tablesOf`), worked
 * out together, a channel each (each channel's the same floats as
 * alone): what `focusWeightOf` weighs shot i of the group by (channel i).
 */
async function sharpnessOf(
  rows: Rows,
  group: Lined[],
  lining: (shot: Lined, reach?: number) => BandInput,
  width: number,
  height: number,
  buffer: GPUBuffer,
): Promise<Grid> {
  const sharp = rows.grid(width, height, 4);
  try {
    await rows.run(
      contrastOf(group.length),
      group.map((shot) => lining(shot, 1)),
      sharp,
      group.map((_, i) => i),
      buffer,
    );
    // A box of one pixel leaves each value as it is.
    const radii = boxRadii(focusRadius(width, height)).filter(Boolean);
    const reach = radii.reduce((sum, r) => sum + r, 0);
    if (reach <= FUSED_REACH && isSoftwareDevice(rows.device)) {
      const other = rows.grid(width, height, 4);
      // From one grid to the other in turn; an even number of boxes in
      // all ends in `sharp`.
      let [now, next] = [sharp, other];
      try {
        for (const down of [false, true]) {
          for (const radius of radii) {
            await rows.run(
              boxAlone(down),
              [down ? around(now, radius) : sameInput(now)],
              next,
              [1 / (radius * 2 + 1), radius],
            );
            [now, next] = [next, now];
          }
        }
      } finally {
        rows.close(other);
      }
    } else if (radii.length && reach <= FUSED_REACH) {
      const across = rows.grid(width, height, 4);
      const values = radii.map((r) => 1 / (r * 2 + 1));
      try {
        await rows.run(
          boxesOf(false, radii),
          [sameInput(sharp)],
          across,
          values,
        );
        await rows.run(
          boxesOf(true, radii),
          [around(across, reach)],
          sharp,
          values,
        );
      } finally {
        rows.close(across);
      }
    }
    for (const radius of reach <= FUSED_REACH ? [] : radii) {
      const across = rows.grid(width, height, 4);
      const values = [1 / (radius * 2 + 1), radius];
      try {
        await rows.run(boxOf(false), [sameInput(sharp)], across, values);
        await rows.run(
          boxOf(true),
          [{ grid: across, reads: boxReads(height, radius) }],
          sharp,
          values,
        );
      } finally {
        rows.close(across);
      }
    }
  } catch (error) {
    rows.close(sharp);
    throw error;
  }
  return sharp;
}

/** The group's tables in turn on the GPU, shot i of the group i of it. */
function tablesOf(device: GPUDevice, group: Lined[], height: number) {
  const rowsOf = height * ROW_FLOATS;
  const together = new Float32Array(group.length * rowsOf);
  for (const [i, { table }] of group.entries()) {
    together.set(table.floats, i * rowsOf);
  }
  const buffer = device.createBuffer({
    size: together.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, together);
  return buffer;
}

/**
 * The shots merged by `mode` (`hdr`, `focus`, `median`, `mean`,
 * `lighten`, `darken`) into `output` (RGBA, opaque, their size), the
 * first the reference the others are lined up to; `merged` told how far
 * (`done` of `of`) as each piece is put up, the next waiting on what it
 * gives back. What it holds does not grow with the shots: a shot of
 * another size is sized when it is used and let go after, the per-pixel
 * modes add one shot at a time to one stack, the median reads each
 * band's shots from a pile, and the blends keep only their weights'
 * total, each shot's weight worked out again as it is blended.
 */
export async function mergeOn(
  rows: Rows,
  shots: GpuShot[],
  mode: string,
  output: Grid,
  merged: (done: number, of: number) => void | Promise<void> = () => {},
  /** Focus stacking keeps each group's sharpness from its first pass to its second (`stackWork`'s `kept`). */
  kept = false,
) {
  const { device } = rows;
  const { width, height } = output;
  const count = shots.length;
  const noted = notedOn(device);
  /**
   * Each shot's table once its warp is found: a shot is merged as soon as
   * its own is, while the others are found.
   */
  const tables = shots.map(async ({ warp }): Promise<Table> => {
    const found = await warp;
    const floats = new Float32Array(height * ROW_FLOATS);
    warpTable(found, width, height, floats, 0);
    const buffer = device.createBuffer({
      size: floats.byteLength,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, floats);
    return { found, floats, buffer };
  });
  // Waited on below; a failure is told there, never unheard.
  for (const table of tables) table.catch(() => {});
  /** A shot as the passes that line it up read it, `reach` rows round each row lined up. */
  const lining = ({ image, table }: Lined, reach = 0): BandInput => ({
    grid: image,
    reads: (from, to) =>
      warpRead(
        table.floats,
        0,
        height,
        Math.max(0, from - reach),
        Math.min(height, to + reach),
      ),
  });
  /** Shot k at the result's size, sized now when it is not. */
  const open = async (k: number): Promise<Lined> => {
    const table = await tables[k];
    const { image } = shots[k];
    return { image: 'whole' in image ? image.whole() : image, table };
  };
  /** Lets go of shot k's grid when it was made here (sized, or lined up). */
  const shut = (k: number, grid: Grid) => {
    if (grid !== shots[k].image) rows.close(grid);
  };
  try {
    if (mode === 'median') {
      await mergeMedian(rows, shots, tables, lining, output, merged);
    } else if (mode !== 'hdr' && mode !== 'focus') {
      // One shot at a time onto the stack, then out.
      const stack = rows.grid(width, height, 4);
      try {
        for (let k = 0; k < count; k++) {
          const shot = await open(k);
          try {
            await rows.run(
              stackedOf(mode, k === 0),
              [...(k ? [sameInput(stack)] : []), lining(shot)],
              stack,
              [],
              shot.table.buffer,
            );
          } finally {
            shut(k, shot.image);
          }
          await merged(k + 1, count + 1);
        }
        await rows.run(stackedOut(mode), [sameInput(stack)], output);
      } finally {
        rows.close(stack);
      }
      await merged(count + 1, count + 1);
    } else {
      await mergeBlended(
        rows,
        mode,
        count,
        open,
        shut,
        lining,
        noted,
        output,
        (done) => merged(done, count * 2),
        kept,
      );
    }
    await rows.validated();
  } finally {
    noted.close();
    for (const table of await Promise.allSettled(tables)) {
      if (table.status === 'fulfilled') table.value.buffer.destroy();
    }
  }
}

/** The median of each pixel's shots, a band's shots lined up into a pile at a time. */
async function mergeMedian(
  rows: Rows,
  shots: GpuShot[],
  tables: Promise<Table>[],
  lining: (shot: Lined, reach?: number) => BandInput,
  output: Grid,
  merged: (done: number, of: number) => void | Promise<void>,
) {
  const { width, height } = output;
  const { device } = rows;
  if (
    shots.length <= MOST_INPUTS &&
    shots.length <= NETWORK &&
    shots.every(({ image }) => !('whole' in image))
  ) {
    // Few enough to bind, all at the result's size: read straight from
    // the shots, their tables one after another in one buffer.
    const found = await Promise.all(tables);
    const each = height * ROW_FLOATS;
    const together = new Float32Array(found.length * each);
    for (const [k, { floats }] of found.entries()) {
      together.set(floats, k * each);
    }
    const buffer = device.createBuffer({
      size: together.byteLength,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, together);
    try {
      await rows.run(
        medianLinedOf(shots.length),
        shots.map(({ image }, k) =>
          lining({ image: image as Grid, table: found[k] }),
        ),
        output,
        [],
        buffer,
      );
    } finally {
      buffer.destroy();
    }
    await merged(height, height);
    return;
  }
  const sources: Pile['sources'] = [];
  for (const [k, { image }] of shots.entries()) {
    const table = await tables[k];
    if (!('whole' in image)) {
      sources.push({
        input: lining({ image, table }),
        values: [0],
        table: table.buffer,
      });
      continue;
    }
    // Sized a band's rows at a time, as the band reads them.
    const rowsOnly: Grid = {
      width,
      height,
      channels: 4,
      texture: null,
      plane: null,
      owned: false,
    };
    sources.push({
      input: lining({ image: rowsOnly, table }),
      values: [0],
      table: table.buffer,
      made: (top, bottom) => image.rows(top, bottom),
    });
  }
  await rows.run(medianOf(shots.length), [], output, [], undefined, undefined, {
    fill: WARP,
    sources,
    banded: merged,
  });
}

/**
 * Exposure fusion or focus stacking: each shot's weight added to their
 * total first, then each shot's weight worked out again, over the total,
 * into the shot lined up's alpha, blended in the pyramid
 * `BLENDED_AT_ONCE` at a time; one shot (focus: a group of them, and
 * their sharpness) weighed at a time; focus
 * stacking `kept`, each group's sharpness held from the first pass to the
 * second rather than worked out again (the same floats). `merged` told
 * the steps done, of twice the shots.
 */
async function mergeBlended(
  rows: Rows,
  mode: string,
  count: number,
  open: (k: number) => Promise<Lined>,
  shut: (k: number, grid: Grid) => void,
  lining: (shot: Lined, reach?: number) => BandInput,
  noted: Noted,
  output: Grid,
  merged: (done: number) => void | Promise<void>,
  kept: boolean,
) {
  const { width, height } = output;
  const group = mode === 'focus' ? AT_ONCE : 1;
  /** Each group's sharpness kept from the first pass, by its first shot. */
  const sharps = new Map<number, Grid>();
  /** The group of shots from `first`, opened. */
  const opened = async (first: number) => {
    const shots: Lined[] = [];
    try {
      for (let k = first; k < Math.min(count, first + group); k++) {
        shots.push(await open(k));
      }
    } catch (error) {
      for (const [i, shot] of shots.entries()) shut(first + i, shot.image);
      throw error;
    }
    return shots;
  };
  /** A grid of weights made by `make` (into it), let go if that fails. */
  const weights = async (make: (out: Grid) => Promise<void>) => {
    const out = rows.grid(width, height, 1);
    try {
      await make(out);
    } catch (error) {
      rows.close(out);
      throw error;
    }
    return out;
  };
  /**
   * How `shots` are weighed: shot i's weight made as `how` says into
   * `out` (`more`: the total), its colors noted; their weights added to
   * a total (`added`: null, made of them); and what that holds let go
   * (focus: the group's sharpness and tables).
   */
  const weigher = async (shots: Lined[], first: number, keep: boolean) => {
    const values = (how: Weighing, at: number[]) =>
      how === 'normal' ? [...at, count] : at;
    if (mode !== 'focus') {
      const weigh = (_: number, how: Weighing, out: Grid, more: BandInput[]) =>
        rows.run(
          fusionWeightOf(how),
          [lining(shots[0], 1), ...more],
          out,
          values(how, [0]),
          shots[0].table.buffer,
          noted,
        );
      return {
        weigh,
        added: async (total: Grid | null) => {
          if (!total) return weights((out) => weigh(0, 'weight', out, []));
          await weigh(0, 'added', total, [sameInput(total)]);
          return total;
        },
        close: () => {},
      };
    }
    const tables = tablesOf(rows.device, shots, height);
    let sharp: Grid;
    try {
      sharp =
        sharps.get(first) ??
        (await sharpnessOf(rows, shots, lining, width, height, tables));
    } catch (error) {
      tables.destroy();
      throw error;
    }
    if (keep) sharps.set(first, sharp);
    const together = shots.map((_, i) => i);
    return {
      // Each shot's weight added in turn, in one pass: the same sums.
      added: async (total: Grid | null) => {
        const kernel = focusWeightsOf(shots.length, !total);
        if (!total) {
          return weights((out) =>
            rows.run(kernel, [sameInput(sharp)], out, together, tables),
          );
        }
        await rows.run(
          kernel,
          [sameInput(sharp), sameInput(total)],
          total,
          together,
          tables,
        );
        return total;
      },
      weigh: (i: number, how: Weighing, out: Grid, more: BandInput[]) =>
        rows.run(
          focusWeightOf(how),
          [
            sameInput(sharp),
            ...(how === 'normal' ? [lining(shots[i])] : []),
            ...more,
          ],
          out,
          values(how, [0, i]),
          shots[i].table.buffer,
          noted,
        ),
      close: () => {
        tables.destroy();
        if (keep) return;
        sharps.delete(first);
        rows.close(sharp);
      },
    };
  };
  // The weights added up, weight after weight, each straight into the
  // total.
  let total: Grid | null = null;
  try {
    for (let first = 0; first < count; first += group) {
      const shots = await opened(first);
      try {
        const { added, close } = await weigher(shots, first, kept);
        try {
          total = await added(total);
        } finally {
          close();
        }
      } finally {
        for (const [i, shot] of shots.entries()) shut(first + i, shot.image);
      }
      await merged(Math.min(count, first + group));
    }
    const sum = sameInput(total as unknown as Grid);
    // Then each again, over the total, into the pyramid with the shot
    // lined up, a group at a time; a shot is let go once it is handed on.
    let held: {
      first: number;
      shots: (Lined | null)[];
      weigh: (
        i: number,
        how: Weighing,
        out: Grid,
        more: BandInput[],
      ) => Promise<void>;
      close: () => void;
    } | null = null;
    const letGo = () => {
      if (!held) return;
      for (const [i, shot] of held.shots.entries()) {
        if (shot) shut(held.first + i, shot.image);
      }
      held.close();
      held = null;
    };
    const pictureOf = async (k: number) => {
      const first = k - (k % group);
      if (held?.first !== first) {
        letGo();
        const shots = await opened(first);
        try {
          held = { first, shots, ...(await weigher(shots, first, false)) };
        } catch (error) {
          for (const [i, shot] of shots.entries()) shut(first + i, shot.image);
          throw error;
        }
      }
      const now = held as unknown as NonNullable<typeof held>;
      const i = k - first;
      const shot = now.shots[i] as Lined;
      const picture = rows.grid(width, height, 4);
      try {
        await now.weigh(i, 'normal', picture, [sum]);
      } catch (error) {
        rows.close(picture);
        throw error;
      } finally {
        now.shots[i] = null;
        shut(k, shot.image);
      }
      return picture;
    };
    try {
      await pyramidBlendOn(
        rows,
        count,
        pictureOf,
        shut,
        (n) => merged(count + n),
        output,
        () => noted.read(),
        BLENDED_AT_ONCE,
      );
    } finally {
      letGo();
    }
  } finally {
    if (total) rows.close(total);
    for (const sharp of sharps.values()) rows.close(sharp);
  }
}
