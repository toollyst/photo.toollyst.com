import { enlargedRows, halvedRows } from '../../../stack/band-rows';
import { halfOf, levelsFor } from '../../../stack/pyramid';
import {
  type BandInput,
  type BandKernel,
  type Grid,
  MOST_INPUTS,
  type Rows,
  sameInput,
} from '../bands';

/*
 * Worker only. `stack/merge.ts`'s `pyramidBlend` on the GPU, pass by pass
 * (`bands.ts`, so the same in memory and a band at a time): each picture
 * and its weight (its alpha) halved level by level with the 1-4-6-4-1
 * kernel (`reduceRows`, each channel alone), each level less the next
 * enlarged (`expandRows`, its places in whole numbers) times the weight
 * added to the blend's level, a few pictures a pass; then the levels
 * collapsed from the top, kept within the pictures' least and most. The
 * same arithmetic in floats.
 */

const KERNEL = /* wgsl */ `
const KERNEL = array<f32, 5>(0.0625, 0.25, 0.375, 0.25, 0.0625);
`;

/** The pixels a workgroup halving works out: RGBA, or one float. */
const REDUCE_GROUP = {
  4: { width: 16, height: 8 },
  1: { width: 16, height: 16 },
} as const;

/**
 * Halving (`reduceRows`): the input is the level twice the size. Each
 * workgroup loads the pixels its own read once into its memory (two
 * each way round twice its block) and sums its 5 × 5 from there: the
 * same sums, a row's five across times its weight, row by row.
 */
const reduceOf = (channels: 1 | 4): BandKernel => {
  const { width, height } = REDUCE_GROUP[channels];
  const across = width * 2 + 3;
  const down = height * 2 + 3;
  const type = channels === 4 ? 'vec4f' : 'f32';
  const one = channels === 4 ? '' : '.r';
  const sum = channels === 4 ? 'sum' : 'vec4f(sum, 0.0, 0.0, 0.0)';
  return {
    name: `reduce ${channels}`,
    inputs: 1,
    output: channels,
    group: { width, height },
    code: /* wgsl */ `
${KERNEL}
var<workgroup> tile: array<${type}, ${across * down}>;
@compute @workgroup_size(${width}, ${height})
fn main(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_id) local: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  let s = band.inputs[0];
  let left = i32(group.x) * ${width};
  let first = band.size.z + i32(group.y) * ${height};
  for (var i = i32(index); i < ${across * down}; i += ${width * height}) {
    tile[i] = load(in0, s, left * 2 - 2 + i % ${across}, first * 2 - 2 + i / ${across})${one};
  }
  workgroupBarrier();
  let x = left + i32(local.x);
  let y = first + i32(local.y);
  if (x >= band.size.x || y >= band.size.w) { return; }
  var sum = ${type}(0.0);
  for (var k = 0; k < 5; k++) {
    var row = ${type}(0.0);
    let at = (i32(local.y) * 2 + k) * ${across} + i32(local.x) * 2;
    for (var j = 0; j < 5; j++) {
      row += tile[at + j] * KERNEL[j];
    }
    sum += row * KERNEL[k];
  }
  textureStore(written, vec2i(x, y - band.size.z), ${sum});
}
`,
    direct: /* wgsl */ `
${KERNEL}
fn pixel(x: i32, y: i32) -> vec4f {
  var sum = ${type}(0.0);
  for (var k = 0; k < 5; k++) {
    var row = ${type}(0.0);
    for (var j = 0; j < 5; j++) {
      row += load(in0, band.inputs[0], x * 2 - 2 + j, y * 2 - 2 + k)${one} * KERNEL[j];
    }
    sum += row * KERNEL[k];
  }
  return ${sum};
}
`,
  };
};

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
 * `count` pictures' levels (in0…) each less its next enlarged (the
 * inputs after the blend's, but on the top level), times its weight (the
 * level's alpha), added to the blend's level (the input after the
 * pictures', but for the first pictures) one after the other: the same
 * sums as a pass a picture.
 */
function addOf(count: number, first: boolean, top: boolean): BandKernel {
  const blend = first ? 0 : 1;
  const levels = Array.from({ length: count }, (_, j) => {
    const next = count + blend + j;
    return `
  var level${j} = load(in${j}, band.inputs[${j}], x, y);
  let w${j} = level${j}.a;
  ${top ? '' : `level${j} = level${j} - enlarged(in${next}, band.inputs[${next}], x, y);`}`;
  }).join('');
  const sums = Array.from(
    { length: count - 1 },
    (_, j) => `
  sum = sum + level${j + 1} * w${j + 1};`,
  ).join('');
  return {
    name: `add level ${count}${first ? ' first' : ''}${top ? ' top' : ''}`,
    inputs: count + blend + (top ? 0 : count),
    output: 4,
    code: /* wgsl */ `
${top ? '' : ENLARGE}
fn pixel(x: i32, y: i32) -> vec4f {${levels}
  var sum = ${first ? 'level0 * w0' : `load(in${count}, band.inputs[${count}], x, y) + level0 * w0`};${sums}
  return sum;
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

/**
 * The most pictures a level's pass adds (`addOf`): their levels and the
 * next enlarged, and the blend's, within the inputs a pass reads
 * (`MOST_INPUTS`).
 */
export const ADDED_AT_ONCE = Math.floor((MOST_INPUTS - 1) / 2);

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
 * Adds pictures (`images`, RGB and its normalized weight in alpha) to the
 * blend: each halved level by level, each level less the next enlarged,
 * times the level's weight, a pass a level for them all.
 */
async function addPictures(rows: Rows, blend: Blend, images: Grid[]) {
  const count = blend.sizes.length;
  const gauss = images.map((image) => [image]);
  try {
    for (const levels of gauss) {
      for (let i = 1; i < count; i++) {
        levels.push(await halved(rows, levels[i - 1]));
      }
    }
    const first = blend.levels.length === 0;
    for (let i = 0; i < count; i++) {
      const top = i === count - 1;
      const { width, height } = blend.sizes[i];
      if (first) blend.levels.push(rows.grid(width, height, 4));
      const inputs = gauss.map((levels) => sameInput(levels[i]));
      if (!first) inputs.push(sameInput(blend.levels[i]));
      if (!top) {
        for (const levels of gauss) {
          inputs.push(enlarging(levels[i + 1], height));
        }
      }
      await rows.run(addOf(images.length, first, top), inputs, blend.levels[i]);
    }
  } finally {
    for (const levels of gauss) {
      for (const level of levels.slice(1)) rows.close(level);
    }
  }
}

/**
 * `pyramidBlend`: `count` pictures blended by their weights into `output`
 * (RGBA, opaque), kept within `rangeOf()` (the pictures' least and most,
 * with 0 and 1, asked for once every picture is added). Each picture is
 * asked for in turn (`pictureOf(k)`: RGB, and its weight, normalized, in
 * alpha), `together` at a time added in one pass a level (at most
 * `ADDED_AT_ONCE`), and `drop(k)` told when it is done with it, `added(n)`
 * once the first `n` are: `together` pictures held at a time.
 */
export async function pyramidBlendOn(
  rows: Rows,
  count: number,
  pictureOf: (k: number) => Promise<Grid>,
  drop: (k: number, image: Grid) => void,
  added: (n: number) => void | Promise<void>,
  output: Grid,
  rangeOf: () => Promise<[number, number]>,
  together = 1,
) {
  if (together < 1 || together > ADDED_AT_ONCE) {
    throw new Error(`Pictures are added ${ADDED_AT_ONCE} at a time at most.`);
  }
  const { width, height } = output;
  const sizes = [{ width, height }];
  for (let i = 1; i < levelsFor(width, height); i++) {
    sizes.push({
      width: halfOf(sizes[i - 1].width),
      height: halfOf(sizes[i - 1].height),
    });
  }
  const blend: Blend = { sizes, levels: [] };
  try {
    for (let k = 0; k < count; k += together) {
      const images: Grid[] = [];
      try {
        for (let j = k; j < Math.min(count, k + together); j++) {
          images.push(await pictureOf(j));
        }
        await addPictures(rows, blend, images);
      } finally {
        for (const [j, image] of images.entries()) drop(k + j, image);
      }
      await added(k + images.length);
    }
    // Collapsed from the top, each level the next enlarged plus its own;
    // the last kept within the range (a pyramid rings a little past
    // what went in) and opaque.
    const top = sizes.length - 1;
    const range = await rangeOf();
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
  }
}
