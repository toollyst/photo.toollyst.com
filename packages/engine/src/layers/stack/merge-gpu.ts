import { boxRadii } from '../../core/pixels/box-blur';
import {
  around,
  type BandInput,
  type BandKernel,
  type Grid,
  MOST_INPUTS,
  type Rows,
  sameInput,
} from '../../render/gpu/bands';
import { BUFFER } from '../../render/gpu/flags';
import {
  NORMALIZE,
  pyramidBlendOn,
  totalOf,
} from '../../render/gpu/math/pyramid';
import type { Warp } from '../../stack/align';
import { ROW_FLOATS, warpRead, warpTable } from '../../stack/band-rows';
import { FOCUS_STEP, focusRadius } from '../../stack/merge-weights';

/*
 * Worker only. Merge photos on the GPU (`stack/merge.ts`'s solvers, pass
 * by pass: `render/gpu/bands.ts`, so the same pixels whole or a band at
 * a time): each shot lined up by its warp (`warpRows`, read where each
 * row's table says: `stack/band-rows.ts`), exposure fusion and focus
 * stacking by their weights blended in pyramids (`render/gpu/math/pyramid.ts`),
 * and the per-pixel modes over the shots that cover each pixel. The
 * same arithmetic in floats; the warps are found on small copies first
 * (`gpu.ts`).
 */

/** A shot to merge, the size of the result: lined up by `warp` (null: as it is, covering everywhere). */
export type GpuShot = { image: Grid; warp: Warp | null };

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

/** Gray (`grayOf`) and |Laplacian| (`contrastRows`) of in0, edges held. */
const CONTRAST_AT = /* wgsl */ `
fn gray(x: i32, y: i32) -> f32 {
  let c = load(in0, band.inputs[0], x, y);
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}
fn contrast_at(x: i32, y: i32) -> f32 {
  return abs(4.0 * gray(x, y) - gray(x + 1, y) - gray(x - 1, y) - gray(x, y + 1) - gray(x, y - 1));
}
`;

/** Where a lined-up shot covers: everywhere (`band_value(0)` 1), or where its alpha is. */
const COVERS = /* wgsl */ `
fn covers(c: vec4f) -> bool {
  return band_value(0u) > 0.5 || c.a > 0.5;
}
`;

/** Each pixel's weight in exposure fusion (`exposureWeight`), 0 where in0 does not cover. */
const FUSION_WEIGHT: BandKernel = {
  name: 'fusion weight',
  inputs: 1,
  output: 1,
  code: /* wgsl */ `
${CONTRAST_AT}
${COVERS}
fn well(v: f32) -> f32 {
  let d = v - 0.5;
  return exp(-(d * d) / (2.0 * 0.2 * 0.2));
}
fn pixel(x: i32, y: i32) -> vec4f {
  let c = load(in0, band.inputs[0], x, y);
  if (!covers(c)) { return vec4f(0.0); }
  let mean = (c.r + c.g + c.b) / 3.0;
  let d = c.rgb - vec3f(mean);
  let saturation = sqrt((d.r * d.r + d.g * d.g + d.b * d.b) / 3.0);
  let w = (contrast_at(x, y) + 1e-3) * (saturation + 1e-3) * well(c.r) * well(c.g) * well(c.b) + 1e-12;
  return vec4f(w, 0.0, 0.0, 0.0);
}
`,
};

/** Each pixel's gray (`grayOf`). */
const GRAY: BandKernel = {
  name: 'gray',
  inputs: 1,
  output: 1,
  code: /* wgsl */ `
${CONTRAST_AT}
fn pixel(x: i32, y: i32) -> vec4f {
  return vec4f(gray(x, y), 0.0, 0.0, 0.0);
}
`,
};

/** How sharp each pixel is: |Laplacian| of the gray in0, and of its 3 × 3 means in1 `FOCUS_STEP` apart. */
const SHARPNESS: BandKernel = {
  name: 'sharpness',
  inputs: 2,
  output: 1,
  code: /* wgsl */ `
fn one(x: i32, y: i32) -> f32 { return load(in0, band.inputs[0], x, y).r; }
fn mean(x: i32, y: i32) -> f32 { return load(in1, band.inputs[1], x, y).r; }
fn pixel(x: i32, y: i32) -> vec4f {
  let s = ${FOCUS_STEP};
  let fine = abs(4.0 * one(x, y) - one(x + 1, y) - one(x - 1, y) - one(x, y + 1) - one(x, y - 1));
  let broad = abs(4.0 * mean(x, y) - mean(x + s, y) - mean(x - s, y) - mean(x, y + s) - mean(x, y - s));
  return vec4f(fine + broad, 0.0, 0.0, 0.0);
}
`,
};

/** One box of `boxBlur` (radius `band_value(1)`, times `band_value(0)`), across or down, edges held. */
const boxOf = (down: boolean): BandKernel => ({
  name: `box ${down ? 'down' : 'across'}`,
  inputs: 1,
  output: 1,
  code: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  let r = i32(band_value(1u));
  var sum = 0.0;
  for (var k = -r; k <= r; k++) {
    sum = sum + load(in0, band.inputs[0], ${down ? 'x, y + k' : 'x + k, y'}).r;
  }
  return vec4f(sum * band_value(0u), 0.0, 0.0, 0.0);
}
`,
});

/** Each pixel's weight in focus stacking (`focusWeight` of in0), 0 where in1 does not cover. */
const FOCUS_WEIGHT: BandKernel = {
  name: 'focus weight',
  inputs: 2,
  output: 1,
  code: /* wgsl */ `
${COVERS}
fn pixel(x: i32, y: i32) -> vec4f {
  if (!covers(load(in1, band.inputs[1], x, y))) { return vec4f(0.0); }
  let s = load(in0, band.inputs[0], x, y).r * 100.0 + 1e-4;
  let s2 = s * s;
  let s4 = s2 * s2;
  return vec4f(s4 * s4, 0.0, 0.0, 0.0);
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

/** A shot's weight in exposure fusion or focus stacking (`image` lined up; `everywhere`: it covers all). */
async function weightOf(
  rows: Rows,
  mode: string,
  image: Grid,
  everywhere: boolean,
): Promise<Grid> {
  const { width, height } = image;
  const covers = everywhere ? 1 : 0;
  const weight = rows.grid(width, height, 1);
  if (mode === 'hdr') {
    await rows.run(FUSION_WEIGHT, [around(image, 1)], weight, [covers]);
    return weight;
  }
  const sharp = rows.grid(width, height, 1);
  /** `boxBlur` of `sigma`, in place. */
  const blur = async (grid: Grid, sigma: number) => {
    for (const radius of boxRadii(sigma)) {
      // A box of one pixel leaves each value as it is.
      if (!radius) continue;
      const across = rows.grid(width, height, 1);
      const values = [1 / (radius * 2 + 1), radius];
      try {
        await rows.run(boxOf(false), [sameInput(grid)], across, values);
        await rows.run(boxOf(true), [around(across, radius)], grid, values);
      } finally {
        rows.close(across);
      }
    }
  };
  try {
    const gray = rows.grid(width, height, 1);
    const mean = rows.grid(width, height, 1);
    try {
      await rows.run(GRAY, [sameInput(image)], gray);
      await rows.run(GRAY, [sameInput(image)], mean);
      await blur(mean, 1);
      await rows.run(
        SHARPNESS,
        [around(gray, 1), around(mean, FOCUS_STEP)],
        sharp,
      );
    } finally {
      rows.close(gray);
      rows.close(mean);
    }
    await blur(sharp, focusRadius(width, height));
    await rows.run(FOCUS_WEIGHT, [sameInput(sharp), sameInput(image)], weight, [
      covers,
    ]);
  } catch (error) {
    rows.close(weight);
    throw error;
  } finally {
    rows.close(sharp);
  }
  return weight;
}

/**
 * The shots merged by `mode` (`hdr`, `focus`, `median`, `mean`,
 * `lighten`, `darken`) into `output` (RGBA, opaque, their size), the
 * first the reference the others are lined up to.
 */
export async function mergeOn(
  rows: Rows,
  shots: GpuShot[],
  mode: string,
  output: Grid,
) {
  const { device } = rows;
  const { width, height } = output;
  const count = shots.length;
  if (count > MOST_INPUTS) {
    throw new Error(`Merge photos merges ${MOST_INPUTS} photos at most.`);
  }
  const table = new Float32Array(count * height * ROW_FLOATS);
  for (const [k, { warp }] of shots.entries()) {
    warpTable(warp, width, height, table, k * height * ROW_FLOATS);
  }
  const buffer = device.createBuffer({
    size: table.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, table);
  /** Shot k as the passes that line it up read it. */
  const lining = (k: number): BandInput => ({
    grid: shots[k].image,
    reads: (from, to) =>
      warpRead(table, k * height * ROW_FLOATS, height, from, to),
  });
  try {
    if (mode !== 'hdr' && mode !== 'focus') {
      await rows.run(
        stackOf(count, mode),
        shots.map((_, k) => lining(k)),
        output,
        [],
        buffer,
      );
      return;
    }
    /** Shot k lined up: as it is when its warp is none. */
    const lined = async (k: number) => {
      if (!shots[k].warp) return shots[k].image;
      const out = rows.grid(width, height, 4);
      try {
        await rows.run(WARP, [lining(k)], out, [k], buffer);
      } catch (error) {
        rows.close(out);
        throw error;
      }
      return out;
    };
    const drop = (k: number, image: Grid) => {
      if (shots[k].warp) rows.close(image);
    };
    // Each shot's weight, and the least and most of them all lined up
    // (the blend keeps within them).
    const weights: Grid[] = [];
    let range: [number, number] = [0, 1];
    try {
      for (let k = 0; k < count; k++) {
        const image = await lined(k);
        try {
          const [least, most] = await rows.range([image]);
          range = [Math.min(range[0], least), Math.max(range[1], most)];
          weights.push(await weightOf(rows, mode, image, !shots[k].warp));
        } finally {
          drop(k, image);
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
      await rows.run(totalOf(count), weights.map(sameInput), total);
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
    await pyramidBlendOn(rows, count, lined, drop, normal, range, output);
  } finally {
    buffer.destroy();
  }
}
