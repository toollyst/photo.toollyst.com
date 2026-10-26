import { boxRadii } from '../../core/box-blur';
import type { Taps } from '../../core/resample-filter';
import {
  type BandInput,
  type BandKernel,
  type Grid,
  type Noted,
  notedOn,
  type Pile,
  type Rows,
  sameInput,
} from '../../render/gpu/bands';
import { BUFFER } from '../../render/gpu/flags';
import { pyramidBlendOn } from '../../render/gpu/pyramid';
import type { Warp } from '../../stack/align';
import {
  ROW_FLOATS,
  type RowSpan,
  rowsAround,
  sizedRows,
  warpRead,
  warpTable,
} from '../../stack/band-rows';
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
 * A shot to merge: at the result's size, or of another size with the
 * taps that size it to it (`filterTaps`' bicubic across and down, `image`
 * halved first as `sizedPicture` halves it: `halvedFor`); lined up by
 * `warp` (null: as it is, covering everywhere), or by the warp it will be
 * once found.
 */
export type GpuShot = {
  image: Grid;
  sized?: { across: Taps; down: Taps };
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
 * A shot of another size (in0) sized to the result and lined up in one
 * pass, never sized whole: each of the four sized pixels round the place
 * (`shot_at`'s, in the result's size) worked out from the shot's own, as
 * `filteredPicture` works it out (across, premultiplied, then down, and
 * the color over its alpha), by its taps after its table's rows (across
 * from `band_value(0)`, `band_value(1)` a column; down from
 * `band_value(2)`, `band_value(3)` a row). The same floats as the shot
 * sized whole, then lined up.
 */
const LINE_SIZED: BandKernel = {
  name: 'line up sized',
  inputs: 1,
  output: 4,
  table: true,
  code: /* wgsl */ `
fn sized_at(s: vec4i, px: i32, py: i32) -> vec3f {
  let across = u32(band_value(0u));
  let ca = u32(band_value(1u));
  let down = u32(band_value(2u));
  let cd = u32(band_value(3u));
  let sx = i32(table[across + u32(px)]);
  let sy = i32(table[down + u32(py)]);
  let wa = across + u32(band.size.x) + u32(px) * ca;
  let wd = down + u32(band.size.y) + u32(py) * cd;
  var sum = vec4f(0.0);
  for (var k = 0u; k < cd; k++) {
    let w = table[wd + k];
    if (w == 0.0) { continue; }
    let row = clamp(sy + i32(k), 0, s.y - 1) - s.z;
    var acc = vec4f(0.0);
    for (var j = 0u; j < ca; j++) {
      let v = table[wa + j];
      if (v == 0.0) { continue; }
      let c = textureLoad(in0, vec2i(clamp(sx + i32(j), 0, s.x - 1), row), 0);
      acc += vec4f(c.rgb, 1.0) * c.a * v;
    }
    sum += acc * w;
  }
  let a = clamp(sum.a, 0.0, 1.0);
  if (a <= 0.0) { return vec3f(0.0); }
  return sum.rgb / a;
}
fn pixel(x: i32, y: i32) -> vec4f {
  let s = band.inputs[0];
  let o = u32(y) * ${ROW_FLOATS}u;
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
  if (x0 > band.size.x - 1) { x0 = band.size.x - 1; tx = 0.0; }
  if (y0 < 0) { y0 = 0; ty = 0.0; }
  if (y0 > band.size.y - 1) { y0 = band.size.y - 1; ty = 0.0; }
  let x1 = min(band.size.x - 1, x0 + 1);
  let y1 = min(band.size.y - 1, y0 + 1);
  let a = sized_at(s, x0, y0);
  let b = sized_at(s, x1, y0);
  let d = sized_at(s, x0, y1);
  let e = sized_at(s, x1, y1);
  let upper = a + (b - a) * tx;
  return vec4f(upper + (d + (e - d) * tx - upper) * ty, 1.0);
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
 * What a weight pass makes of each pixel's weight `w`: the weight
 * (`weight`); the total so far (the last input) plus it, as `totalOf`
 * adds (`added`); or it over the total (the last input), as `NORMALIZE`
 * makes it, one over the shots (`band_value(count)`) where there is none
 * (`normal`). The same floats as those passes, without the weight
 * written between them.
 */
type Weighing = 'weight' | 'added' | 'normal';

function weighing(how: Weighing, total: number, count: number) {
  const sum = `load(in${total}, band.inputs[${total}], x, y).r`;
  return {
    inputs: how === 'weight' ? 0 : 1,
    value:
      how === 'weight'
        ? 'w'
        : how === 'added'
          ? `${sum} + w`
          : `select(1.0 / band_value(${count}u), w / ${sum}, ${sum} > 0.0)`,
  };
}

/**
 * Each pixel's weight in exposure fusion (`exposureWeight`) of the shot
 * (in0, shot `band_value(0)` of the table) lined up, 0 where it does not
 * cover, made as `how` says (the total in1); its colors lined up noted
 * (the blend keeps within them).
 */
function fusionWeightOf(how: Weighing): BandKernel {
  const { inputs, value } = weighing(how, 1, 1);
  return {
    name: `fusion weight${how === 'weight' ? '' : ` ${how}`}`,
    inputs: 1 + inputs,
    output: 1,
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
fn well(v: f32) -> f32 {
  let d = v - 0.5;
  return exp(-(d * d) / (2.0 * 0.2 * 0.2));
}
fn pixel(x: i32, y: i32, i: i32) -> vec4f {
  let c = held[i];
  note(c.rgb);
  var w = 0.0;
  if (c.a > 0.5) {
    let mean = (c.r + c.g + c.b) / 3.0;
    let d = c.rgb - vec3f(mean);
    let saturation = sqrt((d.r * d.r + d.g * d.g + d.b * d.b) / 3.0);
    w = (${CONTRAST_HELD('grays')} + 1e-3) * (saturation + 1e-3) * well(c.r) * well(c.g) * well(c.b) + 1e-12;
  }
  return vec4f(${value}, 0.0, 0.0, 0.0);
}
${heldMain('fill', true)}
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
 * `band_value(1)`), 0 where shot `band_value(0)` (in1) lined up does not
 * cover, made as `how` says (the total in2); its colors lined up noted
 * (the blend keeps within them).
 */
function focusWeightOf(how: Weighing): BandKernel {
  const { inputs, value } = weighing(how, 2, 2);
  return {
    name: `focus weight${how === 'weight' ? '' : ` ${how}`}`,
    inputs: 2 + inputs,
    output: 1,
    table: true,
    notes: true,
    code: /* wgsl */ `
${SHOT_AT}
fn pixel(x: i32, y: i32) -> vec4f {
  let c = shot_at(in1, band.inputs[1], i32(band_value(0u)), x, y);
  note(c.rgb);
  var w = 0.0;
  if (c.a > 0.5) {
    let s = load(in0, band.inputs[0], x, y)[i32(band_value(1u))] * 100.0 + 1e-6;
    let s2 = s * s;
    w = s2 * s2;
  }
  return vec4f(${value}, 0.0, 0.0, 0.0);
}
`,
  };
}

/** The median of a pixel's `n` values in `v` (`stackPixels`): sorted, the middle one or the mean of the middle two. */
const MEDIAN = /* wgsl */ `
  for (var i = 1; i < n; i++) {
    let held = (*v)[i];
    var j = i - 1;
    while (j >= 0 && (*v)[j] > held) {
      (*v)[j + 1] = (*v)[j];
      j = j - 1;
    }
    (*v)[j + 1] = held;
  }
  let middle = n / 2;
  if (n % 2 == 1) { return (*v)[middle]; }
  return ((*v)[middle - 1] + (*v)[middle]) / 2.0;`;

/**
 * The most shots whose median a pixel sorts in its own arrays (three of
 * as many floats, within what a shader's function may hold); past it, it
 * selects the middle ones by their bits (`RADIX`): the same values.
 */
const SORTED = 64;

/**
 * The `rank`th least (from 0) of channel `ch` of the pile's colors that
 * cover the pixel: their bits in the floats' order, 8 at a time from the
 * top, each round counting the values that share what is found so far by
 * their next 8 bits (256 counts, whatever the shots' number). The very
 * value, as sorting finds it.
 */
const RADIX = (count: number) => /* wgsl */ `
fn ordered_of(v: f32) -> u32 {
  let b = bitcast<u32>(v);
  return select(b ^ 0x80000000u, ~b, (b & 0x80000000u) != 0u);
}
fn float_of(o: u32) -> f32 {
  return bitcast<f32>(select(~o, o ^ 0x80000000u, (o & 0x80000000u) != 0u));
}
fn ranked(x: i32, y: i32, ch: i32, rank: u32) -> f32 {
  var found = 0u;
  var mask = 0u;
  var left = rank;
  var counts: array<u32, 256>;
  for (var shift = 24; shift >= 0; shift -= 8) {
    for (var d = 0; d < 256; d++) { counts[d] = 0u; }
    for (var k = 0; k < ${count}; k++) {
      let c = pile_load(k, x, y);
      if (c.a <= 0.5) { continue; }
      let o = ordered_of(c[ch]);
      if ((o & mask) != found) { continue; }
      counts[(o >> u32(shift)) & 255u] += 1u;
    }
    var d = 0u;
    loop {
      if (left < counts[d]) { break; }
      left -= counts[d];
      d += 1u;
    }
    found |= d << u32(shift);
    mask |= 255u << u32(shift);
  }
  return float_of(found);
}
fn median_of(x: i32, y: i32, ch: i32, n: u32) -> f32 {
  let middle = n / 2u;
  if (n % 2u == 1u) { return ranked(x, y, ch, middle); }
  return (ranked(x, y, ch, middle - 1u) + ranked(x, y, ch, middle)) / 2.0;
}
`;

/**
 * Each pixel's median of the shots that cover it (`stackPixels`), read
 * from a pile of `count` shots lined up (`pile_load`).
 */
function medianOf(count: number): BandKernel {
  const sorted = count <= SORTED;
  return {
    name: `stack median ${count}${sorted ? '' : ' by bits'}`,
    inputs: 0,
    output: 4,
    pile: true,
    code: sorted
      ? /* wgsl */ `
fn stat(v: ptr<function, array<f32, ${count}>>, n: i32) -> f32 {${MEDIAN}
}
fn pixel(x: i32, y: i32) -> vec4f {
  var r: array<f32, ${count}>;
  var g: array<f32, ${count}>;
  var b: array<f32, ${count}>;
  var n = 0;
  for (var k = 0; k < ${count}; k++) {
    let c = pile_load(k, x, y);
    if (c.a > 0.5) {
      r[n] = c.r;
      g[n] = c.g;
      b[n] = c.b;
      n = n + 1;
    }
  }
  return vec4f(stat(&r, n), stat(&g, n), stat(&b, n), 1.0);
}
`
      : /* wgsl */ `
${RADIX(count)}
fn pixel(x: i32, y: i32) -> vec4f {
  var n = 0u;
  for (var k = 0; k < ${count}; k++) {
    if (pile_load(k, x, y).a > 0.5) { n += 1u; }
  }
  return vec4f(median_of(x, y, 0, n), median_of(x, y, 1, n), median_of(x, y, 2, n), 1.0);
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

/**
 * A shot's table once its warp is found: the floats its rows are read by
 * (`warpRead`) and the table on the GPU; for a shot of another size, its
 * taps after the rows, the values `LINE_SIZED` reads them by, and the
 * rows of the shot its rows `span` sized read.
 */
type Table = {
  found: Warp | null;
  floats: Float32Array;
  buffer: GPUBuffer;
  sized: { values: number[]; reads: (span: RowSpan) => RowSpan } | null;
};

/** A shot (`image`, at the result's size) and its table, as a pass over it lined up reads it. */
type Lined = { image: Grid; table: Table };

/**
 * The group's (at most `AT_ONCE`) sharpness in focus stacking, read lined
 * up straight from the shots, worked out together, a channel each (each
 * channel's the same floats as alone); then each shot's weight by
 * `weigh(i, inputs, values)` (`focusWeightOf`'s inputs and values).
 */
async function focusWeights(
  rows: Rows,
  group: Lined[],
  lining: (shot: Lined, reach?: number) => BandInput,
  width: number,
  height: number,
  weigh: (i: number, inputs: BandInput[], values: number[]) => Promise<void>,
) {
  const { device } = rows;
  // The group's tables in turn, shot i of the group i of this table.
  const rowsOf = height * ROW_FLOATS;
  const together = new Float32Array(group.length * rowsOf);
  for (const [i, { table }] of group.entries()) {
    together.set(table.floats.subarray(0, rowsOf), i * rowsOf);
  }
  const buffer = device.createBuffer({
    size: together.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, together);
  const sharp = rows.grid(width, height, 4);
  try {
    await rows.run(
      contrastOf(group.length),
      group.map((shot) => lining(shot, 1)),
      sharp,
      group.map((_, i) => i),
      buffer,
    );
    for (const radius of boxRadii(focusRadius(width, height))) {
      // A box of one pixel leaves each value as it is.
      if (!radius) continue;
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
    for (const [i, shot] of group.entries()) {
      await weigh(i, [sameInput(sharp), lining(shot)], [0, i]);
    }
  } finally {
    rows.close(sharp);
    buffer.destroy();
  }
}

/**
 * The shots merged by `mode` (`hdr`, `focus`, `median`, `mean`,
 * `lighten`, `darken`) into `output` (RGBA, opaque, their size), the
 * first the reference the others are lined up to; `merged` told how far
 * (`done` of `of`). What it holds does not grow with the shots: a shot of
 * another size is sized as it is lined up, never whole, the per-pixel
 * modes add one shot at a time to one stack, the median reads each
 * band's shots from a pile, and the blends keep only their weights'
 * total, each shot's weight worked out again as it is blended.
 */
export async function mergeOn(
  rows: Rows,
  shots: GpuShot[],
  mode: string,
  output: Grid,
  merged: (done: number, of: number) => void = () => {},
) {
  const { device } = rows;
  const { width, height } = output;
  const count = shots.length;
  const noted = notedOn(device);
  /**
   * Each shot's table once its warp is found: a shot is merged as soon as
   * its own is, while the others are found.
   */
  const made: GPUBuffer[] = [];
  const upload = (floats: Float32Array) => {
    const buffer = device.createBuffer({
      size: floats.byteLength,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    });
    made.push(buffer);
    device.queue.writeBuffer(buffer, 0, floats);
    return buffer;
  };
  const rowsOf = height * ROW_FLOATS;
  const tables = shots.map(async ({ warp, image, sized }): Promise<Table> => {
    const found = await warp;
    if (!sized) {
      const floats = warpTable(found, width, height);
      return { found, floats, buffer: upload(floats), sized: null };
    }
    // The taps after the rows: where each column's and row's start,
    // then their weights.
    const { across, down } = sized;
    const acrossAt = rowsOf;
    const downAt = acrossAt + width * (1 + across.count);
    const floats = new Float32Array(downAt + height * (1 + down.count));
    warpTable(found, width, height, floats, 0);
    floats.set(across.start, acrossAt);
    floats.set(across.weights, acrossAt + width);
    floats.set(down.start, downAt);
    floats.set(down.weights, downAt + height);
    return {
      found,
      floats,
      buffer: upload(floats),
      sized: {
        values: [acrossAt, across.count, downAt, down.count],
        reads: (span) => sizedRows(down, image.height, span),
      },
    };
  });
  // Waited on below; a failure is told there, never unheard.
  for (const table of tables) table.catch(() => {});
  /** The rows of a shot `table` lines up that rows `from`–`to` read, and `reach` rows round them. */
  const readsOf =
    (table: Table, reach = 0) =>
    (from: number, to: number): RowSpan => {
      const span = warpRead(
        table.floats,
        0,
        height,
        Math.max(0, from - reach),
        Math.min(height, to + reach),
      );
      return table.sized ? table.sized.reads(span) : span;
    };
  /** A shot as the passes that line it up read it, `reach` rows round each row lined up. */
  const lining = ({ image, table }: Lined, reach = 0): BandInput => ({
    grid: image,
    reads: readsOf(table, reach),
  });
  /**
   * The table a shot of another size is read by once lined up: covered
   * where its own is, each pixel where it is.
   */
  const covering = new Map<number, Table>();
  const coveredOf = (k: number, { floats }: Table): Table => {
    let table = covering.get(k);
    if (!table) {
      const covered = new Float32Array(rowsOf);
      for (let y = 0; y < height; y++) {
        const o = y * ROW_FLOATS;
        covered.set([floats[o], floats[o + 1], 0, y], o);
      }
      table = {
        found: null,
        floats: covered,
        buffer: upload(covered),
        sized: null,
      };
      covering.set(k, table);
    }
    return table;
  };
  /** Shot k at the result's size: a shot of another size sized and lined up now, in one pass. */
  const open = async (k: number): Promise<Lined> => {
    const table = await tables[k];
    const { image } = shots[k];
    if (!table.sized) return { image, table };
    const lined = rows.grid(width, height, 4);
    try {
      await rows.run(
        LINE_SIZED,
        [{ grid: image, reads: readsOf(table) }],
        lined,
        table.sized.values,
        table.buffer,
      );
    } catch (error) {
      rows.close(lined);
      throw error;
    }
    return { image: lined, table: coveredOf(k, table) };
  };

  /** Lets go of shot k's grid when it was made here (sized, or lined up). */
  const shut = (k: number, grid: Grid) => {
    if (grid !== shots[k].image) rows.close(grid);
  };
  try {
    if (mode === 'median') {
      await mergeMedian(rows, tables, readsOf, output, merged, shots);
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
          merged(k + 1, count + 1);
        }
        await rows.run(stackedOut(mode), [sameInput(stack)], output);
      } finally {
        rows.close(stack);
      }
      merged(count + 1, count + 1);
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
      );
    }
    await rows.validated();
  } finally {
    noted.close();
    await Promise.allSettled(tables);
    for (const buffer of made) buffer.destroy();
  }
}

/** The median of each pixel's shots, a band's shots lined up (and sized) into a pile at a time. */
async function mergeMedian(
  rows: Rows,
  tables: Promise<Table>[],
  readsOf: (table: Table) => (from: number, to: number) => RowSpan,
  output: Grid,
  merged: (done: number, of: number) => void,
  shots: GpuShot[],
) {
  const sources: Pile['sources'] = [];
  for (const [k, { image }] of shots.entries()) {
    const table = await tables[k];
    sources.push({
      input: { grid: image, reads: readsOf(table) },
      values: table.sized ? table.sized.values : [0],
      table: table.buffer,
      fill: table.sized ? LINE_SIZED : WARP,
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
 * blended in the pyramid with the shot lined up; one shot (focus: a group
 * of them) held at a time. `merged` told the steps done, of twice the
 * shots.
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
  merged: (done: number) => void,
) {
  const { width, height } = output;
  const group = mode === 'focus' ? AT_ONCE : 1;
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
  /**
   * The weight of each of `shots` worked out (each colors noted) by `run`
   * (its kernel as `how` would make it, its inputs and values, its shot's
   * table).
   */
  const weigh = async (
    shots: Lined[],
    run: (
      kernel: (how: Weighing) => BandKernel,
      inputs: BandInput[],
      values: number[],
      table: GPUBuffer,
    ) => Promise<void>,
  ) => {
    if (mode === 'focus') {
      await focusWeights(
        rows,
        shots,
        lining,
        width,
        height,
        (i, inputs, values) =>
          run(focusWeightOf, inputs, values, shots[i].table.buffer),
      );
    } else {
      await run(
        fusionWeightOf,
        [lining(shots[0], 1)],
        [0],
        shots[0].table.buffer,
      );
    }
  };
  // The weights added up, weight after weight (`totalOf`'s sum), each
  // straight into the total.
  let total: Grid | null = null;
  try {
    for (let first = 0; first < count; first += group) {
      const shots = await opened(first);
      try {
        await weigh(shots, async (kernel, inputs, values, table) => {
          if (total) {
            await rows.run(
              kernel('added'),
              [...inputs, sameInput(total)],
              total,
              values,
              table,
              noted,
            );
            return;
          }
          const weight = rows.grid(width, height, 1);
          try {
            await rows.run(
              kernel('weight'),
              inputs,
              weight,
              values,
              table,
              noted,
            );
          } catch (error) {
            rows.close(weight);
            throw error;
          }
          total = weight;
        });
      } finally {
        for (const [i, shot] of shots.entries()) shut(first + i, shot.image);
      }
      merged(Math.min(count, first + group));
    }
    const sum = total as unknown as Grid;
    // Then each again, over the total, into the pyramid, a group at a
    // time; a shot and its weight handed on are no longer held.
    let held: {
      first: number;
      shots: (Lined | null)[];
      weights: (Grid | null)[];
    } | null = null;
    const letGo = () => {
      if (!held) return;
      for (const [i, shot] of held.shots.entries()) {
        if (shot) shut(held.first + i, shot.image);
      }
      for (const weight of held.weights) if (weight) rows.close(weight);
      held = null;
    };
    /** The group from `first` and each shot's weight over the total. */
    const normalOf = async (first: number) => {
      const shots = await opened(first);
      const weights: Grid[] = [];
      try {
        await weigh(shots, async (kernel, inputs, values, table) => {
          const weight = rows.grid(width, height, 1);
          weights.push(weight);
          await rows.run(
            kernel('normal'),
            [...inputs, sameInput(sum)],
            weight,
            [...values, count],
            table,
            noted,
          );
        });
      } catch (error) {
        for (const [i, shot] of shots.entries()) shut(first + i, shot.image);
        for (const weight of weights) rows.close(weight);
        throw error;
      }
      return { first, shots, weights };
    };
    const pictureOf = async (k: number) => {
      const first = k - (k % group);
      if (held?.first !== first) {
        letGo();
        held = await normalOf(first);
      }
      const now = held;
      const i = k - first;
      const shot = now.shots[i] as Lined;
      const weight = now.weights[i] as Grid;
      now.weights[i] = null;
      now.shots[i] = null;
      if (!shot.table.found) return { image: shot.image, weight };
      // Lined up into a grid of its own; the shot as it was let go.
      const image = rows.grid(width, height, 4);
      try {
        await rows.run(WARP, [lining(shot)], image, [0], shot.table.buffer);
      } catch (error) {
        rows.close(image);
        rows.close(weight);
        throw error;
      } finally {
        shut(k, shot.image);
      }
      return { image, weight };
    };
    try {
      await pyramidBlendOn(
        rows,
        count,
        pictureOf,
        (k, image) => {
          shut(k, image);
          merged(count + k + 1);
        },
        output,
        () => noted.read(),
      );
    } finally {
      letGo();
    }
  } finally {
    if (total) rows.close(total);
  }
}
