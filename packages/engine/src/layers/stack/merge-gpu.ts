import { boxRadii } from '../../core/box-blur';
import {
  type BandInput,
  type BandKernel,
  type Grid,
  MOST_INPUTS,
  type Noted,
  notedOn,
  type Rows,
  sameInput,
} from '../../render/gpu/bands';
import { BUFFER } from '../../render/gpu/flags';
import { NORMALIZE, pyramidBlendOn, totalOf } from '../../render/gpu/pyramid';
import type { Warp } from '../../stack/align';
import {
  ROW_FLOATS,
  rowsAround,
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
 * A shot to merge, the size of the result: lined up by `warp` (null: as
 * it is, covering everywhere), or by the warp it will be once found.
 */
export type GpuShot = {
  image: Grid;
  warp: Warp | null | Promise<Warp | null>;
};

/**
 * Shot k's pixel (`x`, `y`) lined up (`warpRows`): its four pixels round
 * the place its row of `table` says, mixed; alpha 1 where it covers, all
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
 * Each pixel's weight in exposure fusion (`exposureWeight`) of the shot
 * (in0, shot `band_value(0)` of the table) lined up, 0 where it does not
 * cover; its colors lined up noted (the blend keeps within them).
 */
const FUSION_WEIGHT: BandKernel = {
  name: 'fusion weight',
  inputs: 1,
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
  if (c.a <= 0.5) { return vec4f(0.0); }
  let mean = (c.r + c.g + c.b) / 3.0;
  let d = c.rgb - vec3f(mean);
  let saturation = sqrt((d.r * d.r + d.g * d.g + d.b * d.b) / 3.0);
  let w = (${CONTRAST_HELD('grays')} + 1e-3) * (saturation + 1e-3) * well(c.r) * well(c.g) * well(c.b) + 1e-12;
  return vec4f(w, 0.0, 0.0, 0.0);
}
${heldMain('fill', true)}
`,
};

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
 * cover; its colors lined up noted (the blend keeps within them).
 */
const FOCUS_WEIGHT: BandKernel = {
  name: 'focus weight',
  inputs: 2,
  output: 1,
  table: true,
  notes: true,
  code: /* wgsl */ `
${SHOT_AT}
fn pixel(x: i32, y: i32) -> vec4f {
  let c = shot_at(in1, band.inputs[1], i32(band_value(0u)), x, y);
  note(c.rgb);
  if (c.a <= 0.5) { return vec4f(0.0); }
  let s = load(in0, band.inputs[0], x, y)[i32(band_value(1u))] * 100.0 + 1e-6;
  let s2 = s * s;
  return vec4f(s2 * s2, 0.0, 0.0, 0.0);
}
`,
};

const STATS: Record<string, string> = {
  mean: /* wgsl */ `
  var sum = 0.0;
  for (var i = 0; i < n; i++) { sum = sum + (*v)[i]; }
  return sum / f32(n);`,
  lighten: /* wgsl */ `
  var most = (*v)[0];
  for (var i = 1; i < n; i++) { most = max(most, (*v)[i]); }
  return most;`,
  darken: /* wgsl */ `
  var least = (*v)[0];
  for (var i = 1; i < n; i++) { least = min(least, (*v)[i]); }
  return least;`,
  median: /* wgsl */ `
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
  return ((*v)[middle - 1] + (*v)[middle]) / 2.0;`,
};

/** `stackPixels` over `count` shots (`mode`: mean, lighten, darken, median), each lined up where it covers. */
function stackOf(count: number, mode: string): BandKernel {
  const stat = STATS[mode];
  if (!stat) throw new Error(`Merge photos has no mode "${mode}".`);
  const shots = Array.from(
    { length: count },
    (_, k) => /* wgsl */ `
  {
    let c = shot_at(in${k}, band.inputs[${k}], ${k}, x, y);
    if (c.a > 0.5) {
      r[n] = c.r;
      g[n] = c.g;
      b[n] = c.b;
      n = n + 1;
    }
  }`,
  ).join('');
  return {
    name: `stack ${mode} ${count}`,
    inputs: count,
    output: 4,
    table: true,
    code: /* wgsl */ `
${SHOT_AT}
fn stat(v: ptr<function, array<f32, ${count}>>, n: i32) -> f32 {${stat}
}
fn pixel(x: i32, y: i32) -> vec4f {
  var r: array<f32, ${count}>;
  var g: array<f32, ${count}>;
  var b: array<f32, ${count}>;
  var n = 0;${shots}
  return vec4f(stat(&r, n), stat(&g, n), stat(&b, n), 1.0);
}
`,
  };
}

/**
 * `stackOf` over a pile of `count` shots lined up (`pile_load`): the
 * mean, lightest and darkest kept as each shot is read, the median from
 * them all.
 */
function piledStackOf(count: number, mode: string): BandKernel {
  const read = (keep: string) => /* wgsl */ `
  for (var k = 0; k < ${count}; k++) {
    let c = pile_load(k, x, y);
    if (c.a > 0.5) {${keep}
      n = n + 1;
    }
  }`;
  const kept: Record<string, string> = {
    mean: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  var sum = vec3f(0.0);
  var n = 0;${read(`
      sum = sum + c.rgb;`)}
  return vec4f(sum / f32(n), 1.0);
}`,
    lighten: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  var most = vec3f(0.0);
  var n = 0;${read(`
      most = select(max(most, c.rgb), c.rgb, n == 0);`)}
  return vec4f(most, 1.0);
}`,
    darken: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  var least = vec3f(0.0);
  var n = 0;${read(`
      least = select(min(least, c.rgb), c.rgb, n == 0);`)}
  return vec4f(least, 1.0);
}`,
    median: /* wgsl */ `
fn stat(v: ptr<function, array<f32, ${count}>>, n: i32) -> f32 {${STATS.median}
}
fn pixel(x: i32, y: i32) -> vec4f {
  var r: array<f32, ${count}>;
  var g: array<f32, ${count}>;
  var b: array<f32, ${count}>;
  var n = 0;${read(`
      r[n] = c.r;
      g[n] = c.g;
      b[n] = c.b;`)}
  return vec4f(stat(&r, n), stat(&g, n), stat(&b, n), 1.0);
}`,
  };
  const code = kept[mode];
  if (!code) throw new Error(`Merge photos has no mode "${mode}".`);
  return {
    name: `stack ${mode} ${count} piled`,
    inputs: 0,
    output: 4,
    pile: true,
    code,
  };
}

/** How many shots focus stacking works out the sharpness of at once, a channel each. */
const AT_ONCE = 4;

/**
 * The shots' (`ks`, at most `AT_ONCE`) weights in focus stacking, read
 * lined up straight from the shots (`shot(k, reach)`: the rows a pass
 * reads of shot k, `reach` rows round its own lined up) by `table`, their
 * colors lined up noted in `noted`: their sharpness worked out together,
 * a channel each (each channel's the same floats as alone).
 */
async function focusWeights(
  rows: Rows,
  ks: number[],
  shot: (k: number, reach: number) => BandInput,
  table: GPUBuffer,
  noted: Noted,
  width: number,
  height: number,
): Promise<Grid[]> {
  const weights: Grid[] = [];
  const sharp = rows.grid(width, height, 4);
  try {
    await rows.run(
      contrastOf(ks.length),
      ks.map((k) => shot(k, 1)),
      sharp,
      ks,
      table,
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
    for (const [i, k] of ks.entries()) {
      const weight = rows.grid(width, height, 1);
      weights.push(weight);
      await rows.run(
        FOCUS_WEIGHT,
        [sameInput(sharp), shot(k, 0)],
        weight,
        [k, i],
        table,
        noted,
      );
    }
  } catch (error) {
    for (const weight of weights) rows.close(weight);
    throw error;
  } finally {
    rows.close(sharp);
  }
  return weights;
}

/**
 * The shots merged by `mode` (`hdr`, `focus`, `median`, `mean`,
 * `lighten`, `darken`) into `output` (RGBA, opaque, their size), the
 * first the reference the others are lined up to; `merged` told how many
 * are merged (the blends' shot by shot, the others' all at once).
 */
export async function mergeOn(
  rows: Rows,
  shots: GpuShot[],
  mode: string,
  output: Grid,
  merged: (done: number) => void = () => {},
) {
  const { device } = rows;
  const { width, height } = output;
  const count = shots.length;
  const table = new Float32Array(count * height * ROW_FLOATS);
  const buffer = device.createBuffer({
    size: table.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  const noted = notedOn(device);
  /**
   * Each shot's warp, its rows of the table written once it is found: a
   * shot is merged as soon as its own is, while the others are found.
   */
  const warps = shots.map(async ({ warp }, k) => {
    const found = await warp;
    const at = k * height * ROW_FLOATS;
    warpTable(found, width, height, table, at);
    device.queue.writeBuffer(
      buffer,
      at * 4,
      table.subarray(at, at + height * ROW_FLOATS),
    );
    return found;
  });
  // Waited on below; a failure is told there, never unheard.
  for (const warp of warps) warp.catch(() => {});
  /** Shot k as the passes that line it up read it, `reach` rows round each row lined up. */
  const lining = (k: number, reach = 0): BandInput => ({
    grid: shots[k].image,
    reads: (from, to) =>
      warpRead(
        table,
        k * height * ROW_FLOATS,
        height,
        Math.max(0, from - reach),
        Math.min(height, to + reach),
      ),
  });
  try {
    if (mode !== 'hdr' && mode !== 'focus') {
      await Promise.all(warps);
      if (count <= MOST_INPUTS) {
        await rows.run(
          stackOf(count, mode),
          shots.map((_, k) => lining(k)),
          output,
          [],
          buffer,
        );
        merged(count);
        return;
      }
      // More shots than a pass binds: each band's shots lined up into a
      // pile, read as one.
      await rows.run(
        piledStackOf(count, mode),
        [],
        output,
        [],
        buffer,
        undefined,
        {
          fill: WARP,
          sources: shots.map((_, k) => ({ input: lining(k), values: [k] })),
        },
      );
      merged(count);
      return;
    }
    // Each shot's weight, and the least and most of them all lined up.
    const weights: Grid[] = [];
    try {
      if (mode === 'hdr') {
        for (let k = 0; k < count; k++) {
          await warps[k];
          const weight = rows.grid(width, height, 1);
          weights.push(weight);
          await rows.run(
            FUSION_WEIGHT,
            [lining(k, 1)],
            weight,
            [k],
            buffer,
            noted,
          );
        }
      } else {
        for (let first = 0; first < count; first += AT_ONCE) {
          const ks = Array.from(
            { length: Math.min(AT_ONCE, count - first) },
            (_, i) => first + i,
          );
          await Promise.all(ks.map((k) => warps[k]));
          weights.push(
            ...(await focusWeights(
              rows,
              ks,
              lining,
              buffer,
              noted,
              width,
              height,
            )),
          );
        }
      }
    } catch (error) {
      for (const weight of weights) rows.close(weight);
      throw error;
    }
    // Normalized: each pixel's weights add up to one.
    const total = rows.grid(width, height, 1);
    const normal: Grid[] = [];
    try {
      // As many as a pass binds at a time, the total so far first (the
      // same sum, weight after weight).
      for (let first = 0; first < count; ) {
        const carried = first ? [total] : [];
        const next = Math.min(count, first + MOST_INPUTS - carried.length);
        await rows.run(
          totalOf(carried.length + next - first),
          [...carried, ...weights.slice(first, next)].map(sameInput),
          total,
        );
        first = next;
      }
      for (const weight of weights) {
        const out = rows.grid(width, height, 1);
        normal.push(out);
        await rows.run(NORMALIZE, [sameInput(weight), sameInput(total)], out, [
          count,
        ]);
        rows.close(weight);
      }
    } catch (error) {
      for (const grid of [...weights, ...normal]) rows.close(grid);
      throw error;
    } finally {
      rows.close(total);
    }
    /** Shot k lined up: as it is when its warp is none. */
    const linedUp = async (k: number) => {
      if (!(await warps[k])) return shots[k].image;
      const image = rows.grid(width, height, 4);
      try {
        await rows.run(WARP, [lining(k)], image, [k], buffer);
      } catch (error) {
        rows.close(image);
        throw error;
      }
      return image;
    };
    const drop = (k: number, image: Grid) => {
      if (image !== shots[k].image) rows.close(image);
      merged(k + 1);
    };
    await pyramidBlendOn(rows, count, linedUp, drop, normal, output, () =>
      noted.read(),
    );
  } finally {
    buffer.destroy();
    noted.close();
  }
}
