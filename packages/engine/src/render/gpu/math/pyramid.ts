import { enlargedRows, halvedRows } from '../../../stack/band-rows';
import { halfOf, levelsFor } from '../../../stack/pyramid';
import {
  type BandInput,
  type BandKernel,
  type Grid,
  type Rows,
  sameInput,
} from '../bands';

/*
 * Worker only. `stack/merge.ts`'s `pyramidBlend` on the GPU, pass by pass
 * (`bands.ts`, so the same in memory and a band at a time): each picture
 * and its weight halved level by level with the 1-4-6-4-1 kernel
 * (`reduceRows`), each level less the next enlarged (`expandRows`, its
 * places in whole numbers) times the weight added to the blend's level,
 * picture after picture; then the levels collapsed from the top, kept
 * within the pictures' least and most. The same arithmetic in floats.
 */

const KERNEL = /* wgsl */ `
const KERNEL = array<f32, 5>(0.0625, 0.25, 0.375, 0.25, 0.0625);
`;

/** Halving (`reduceRows`): the input is the level twice the size. */
const reduceOf = (channels: 1 | 4): BandKernel => ({
  name: `reduce ${channels}`,
  inputs: 1,
  output: channels,
  code: /* wgsl */ `
${KERNEL}
fn pixel(x: i32, y: i32) -> vec4f {
  let s = band.inputs[0];
  var sum = vec4f(0.0);
  for (var k = 0; k < 5; k++) {
    var across = vec4f(0.0);
    for (var j = 0; j < 5; j++) {
      across += load(in0, s, x * 2 + j - 2, y * 2 + k - 2) * KERNEL[j];
    }
    sum += across * KERNEL[k];
  }
  return sum;
}
`,
});

/**
 * Enlarging (`expandRows`): pixel (`x`, `y`) of the level `band.size`
 * from the one at `s`, bilinear, its places ((2i + 1)·small − big) / 2big
 * worked out in whole numbers.
 */
const ENLARGE = /* wgsl */ `
fn spot(i: i32, small: i32, big: i32) -> vec2f {
  let at = (2 * i + 1) * small - big;
  let per = 2 * big;
  if (at <= 0) { return vec2f(0.0, 0.0); }
  let whole = at / per;
  if (whole >= small - 1) { return vec2f(f32(small - 1), 0.0); }
  return vec2f(f32(whole), f32(at - whole * per) / f32(per));
}
fn enlarged(t: texture_2d<f32>, s: vec4i, x: i32, y: i32) -> vec4f {
  let sx = spot(x, s.x, band.size.x);
  let sy = spot(y, s.y, band.size.y);
  let x0 = i32(sx.x);
  let y0 = i32(sy.x);
  let x1 = min(s.x - 1, x0 + 1);
  let y1 = min(s.y - 1, y0 + 1);
  let a = textureLoad(t, vec2i(x0, y0 - s.z), 0);
  let b = textureLoad(t, vec2i(x1, y0 - s.z), 0);
  let d = textureLoad(t, vec2i(x0, y1 - s.z), 0);
  let e = textureLoad(t, vec2i(x1, y1 - s.z), 0);
  let upper = a + (b - a) * sx.y;
  return upper + (d + (e - d) * sx.y - upper) * sy.y;
}
`;

/**
 * A picture's level (in0) less the next enlarged (last input, but on
 * the top level), times its weight (in1), added to the blend's level
 * (in2, but for the first picture).
 */
function addOf(first: boolean, top: boolean): BandKernel {
  const next = first ? 2 : 3;
  return {
    name: `add level${first ? ' first' : ''}${top ? ' top' : ''}`,
    inputs: 2 + (first ? 0 : 1) + (top ? 0 : 1),
    output: 4,
    code: /* wgsl */ `
${top ? '' : ENLARGE}
fn pixel(x: i32, y: i32) -> vec4f {
  var level = load(in0, band.inputs[0], x, y);
  ${top ? '' : `level = level - enlarged(in${next}, band.inputs[${next}], x, y);`}
  let w = load(in1, band.inputs[1], x, y).r;
  return ${first ? 'level * w' : 'load(in2, band.inputs[2], x, y) + level * w'};
}
`,
  };
}

/**
 * The blend's level (in0) plus the level above it enlarged (in1, but for
 * a blend of one level); the last kept within `band_value(0)`–
 * `band_value(1)` and opaque.
 */
function collapseOf(last: boolean, above: boolean): BandKernel {
  const sum = above
    ? 'load(in0, band.inputs[0], x, y) + enlarged(in1, band.inputs[1], x, y)'
    : 'load(in0, band.inputs[0], x, y)';
  return {
    name: `collapse${last ? ' last' : ''}${above ? '' : ' alone'}`,
    inputs: above ? 2 : 1,
    output: 4,
    code: /* wgsl */ `
${above ? ENLARGE : ''}
fn pixel(x: i32, y: i32) -> vec4f {
  let v = ${sum};
  ${
    last
      ? 'return vec4f(max(vec3f(band_value(0u)), min(vec3f(band_value(1u)), v.rgb)), 1.0);'
      : 'return v;'
  }
}
`,
  };
}

/** Each pixel's weights added up, picture after picture (`count` inputs). */
export function totalOf(count: number): BandKernel {
  const adds = Array.from(
    { length: count },
    (_, k) => `  total = total + load(in${k}, band.inputs[${k}], x, y).r;`,
  ).join('\n');
  return {
    name: `total ${count}`,
    inputs: count,
    output: 1,
    code: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  var total = 0.0;
${adds}
  return vec4f(total, 0.0, 0.0, 0.0);
}
`,
  };
}

/** A weight (in0) over the total (in1), or one over the count (`band_value(0)`) where there is none. */
export const NORMALIZE: BandKernel = {
  name: 'normalize',
  inputs: 2,
  output: 1,
  code: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  let w = load(in0, band.inputs[0], x, y).r;
  let total = load(in1, band.inputs[1], x, y).r;
  return vec4f(select(1.0 / band_value(0u), w / total, total > 0.0), 0.0, 0.0, 0.0);
}
`,
};

/** `grid` enlarged to `tall` rows. */
const enlarging = (grid: Grid, tall: number): BandInput => ({
  grid,
  reads: (from, to) => enlargedRows(grid.height, tall, from, to),
});

/** `grid` (a level) halved. */
async function halved(rows: Rows, grid: Grid): Promise<Grid> {
  const out = rows.grid(halfOf(grid.width), halfOf(grid.height), grid.channels);
  await rows.run(
    reduceOf(grid.channels),
    [{ grid, reads: (from, to) => halvedRows(grid.height, from, to) }],
    out,
  );
  return out;
}

/** The blend's levels: its sizes, and the grids added to (made for the first picture). */
type Blend = { sizes: { width: number; height: number }[]; levels: Grid[] };

/**
 * Adds a picture (`image`, RGBA) to the blend by its weight (`weight`,
 * normalized; let go here): both halved level by level, each level of
 * the picture less the next enlarged, times the weight's level.
 */
async function addPicture(rows: Rows, blend: Blend, image: Grid, weight: Grid) {
  const count = blend.sizes.length;
  const gauss = [image];
  const weights = [weight];
  try {
    for (let i = 1; i < count; i++) {
      gauss.push(await halved(rows, gauss[i - 1]));
      weights.push(await halved(rows, weights[i - 1]));
    }
    const first = blend.levels.length === 0;
    for (let i = 0; i < count; i++) {
      const top = i === count - 1;
      const { width, height } = blend.sizes[i];
      if (first) blend.levels.push(rows.grid(width, height, 4));
      const inputs = [sameInput(gauss[i]), sameInput(weights[i])];
      if (!first) inputs.push(sameInput(blend.levels[i]));
      if (!top) inputs.push(enlarging(gauss[i + 1], height));
      await rows.run(addOf(first, top), inputs, blend.levels[i]);
    }
  } finally {
    for (const level of gauss.slice(1)) rows.close(level);
    for (const level of weights) rows.close(level);
  }
}

/**
 * `pyramidBlend`: `count` pictures (`imageOf(k)`, RGBA, `drop(k)` told
 * when it is done with each) blended by `weights` (one float a pixel
 * each, normalized; let go here) into `output` (RGBA, opaque), kept
 * within `range` (the pictures' least and most, with 0 and 1).
 */
export async function pyramidBlendOn(
  rows: Rows,
  count: number,
  imageOf: (k: number) => Promise<Grid>,
  drop: (k: number, image: Grid) => void,
  weights: Grid[],
  range: [number, number],
  output: Grid,
) {
  const { width, height } = output;
  const sizes = [{ width, height }];
  for (let i = 1; i < levelsFor(width, height); i++) {
    sizes.push({
      width: halfOf(sizes[i - 1].width),
      height: halfOf(sizes[i - 1].height),
    });
  }
  const blend: Blend = { sizes, levels: [] };
  let added = 0;
  try {
    for (let k = 0; k < count; k++) {
      const image = await imageOf(k);
      added = k + 1;
      try {
        await addPicture(rows, blend, image, weights[k]);
      } finally {
        drop(k, image);
      }
    }
    // Collapsed from the top, each level the next enlarged plus its own;
    // the last kept within the range (a pyramid rings a little past
    // what went in) and opaque.
    const top = sizes.length - 1;
    if (!top) {
      await rows.run(
        collapseOf(true, false),
        [sameInput(blend.levels[0])],
        output,
        range,
      );
    }
    let above = blend.levels[top];
    for (let i = top - 1; i >= 0; i--) {
      const last = i === 0;
      const target = last
        ? output
        : rows.grid(sizes[i].width, sizes[i].height, 4);
      await rows.run(
        collapseOf(last, true),
        [sameInput(blend.levels[i]), enlarging(above, sizes[i].height)],
        target,
        last ? range : [],
      );
      rows.close(above);
      rows.close(blend.levels[i]);
      above = target;
    }
  } finally {
    for (const level of blend.levels) rows.close(level);
    // Weights never added (something failed first) are let go here.
    for (const weight of weights.slice(added)) rows.close(weight);
  }
}
