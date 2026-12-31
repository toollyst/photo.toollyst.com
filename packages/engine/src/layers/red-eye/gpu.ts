import { type PixelTest, testedBoxesOf } from '../../render/gpu/bounds';
import { type CountPass, runCountPass } from '../../render/gpu/math/count';
import { type DoubtTest, doubtsOf } from '../../render/gpu/math/doubts';
import { type PackedPass, packedIn } from '../../render/gpu/math/packed';
import {
  boxesBytes,
  floatsOf,
  floatsOfBoxes,
  type Picture,
  type PictureBox,
  withParts,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import {
  type Eyes,
  eyesOf,
  findPupils,
  lightOf,
  markOf,
  middleLight,
  type Pupil,
  paintEyes,
  type RedEyeSettings,
  redEyeBounds,
  SPOT_LEAST,
  type SpotMarks,
  spotMarks,
} from '../../retouch/red-eye';
import type { redEye } from './spec';

/*
 * Worker only. Red Eye and Pet Eye for the GPU engine
 * (`retouch/red-eye.ts`). The GPU finds the box, within the area, of the
 * pixels that could be a spot (with none to start a patch the picture is
 * left as it is), the area's middle light a pet's shine stands out from,
 * and each pixel's part in a spot, two bits of it; pupils are found among
 * those bits on the CPU, and only the boxes round them are read, painted
 * and put back. What the GPU's floats can't tell from the CPU's (a pixel on
 * the very edge of a spot) the CPU decides from its color.
 */

type Kind = NonNullable<RedEyeSettings['kind']>;

/** The most pixels decided on the CPU one by one: past them (a flat color on a spot's very edge) the whole area is read. */
const MOST_DOUBTS = 250_000;

const LEVELS = /* wgsl */ `
  let r = c.r * 255.0;
  let g = c.g * 255.0;
  let b = c.b * 255.0;`;

/**
 * The pixels in the area (`values`: left, top, right, bottom) that could
 * be a spot (`SPOT_LEAST`'s levels, a little under, as float rounding
 * may move them): 2 where one could start a patch, 1 where one could
 * only grow it.
 */
const spotTest = (kind: Kind): PixelTest => ({
  name: `red eye: could be a spot (${kind})`,
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  let p = vec2f(at);
  if (p.x < values.x || p.y < values.y || p.x >= values.z || p.y >= values.w) { return 0u; }
${LEVELS}
${
  kind === 'red'
    ? `  let rest = (g + b) / 2.0;
  if (r < ${SPOT_LEAST.red - 0.01} || r < rest * ${SPOT_LEAST.over} - 0.01 - abs(rest) * 1e-5) { return 0u; }
  let k = (r - rest) / max(1.0, r);
  if (k >= ${SPOT_LEAST.start * 0.6 - 1e-3}) { return 2u; }
  if (k >= ${SPOT_LEAST.grow * 0.6 - 1e-3}) { return 1u; }
  return 0u;`
    : `  let light = 0.3 * r + 0.59 * g + 0.11 * b;
  if (light >= ${SPOT_LEAST.shine + SPOT_LEAST.start * 70 - 0.01}) { return 2u; }
  if (light >= ${SPOT_LEAST.shine + SPOT_LEAST.grow * 70 - 0.01}) { return 1u; }
  return 0u;`
}
}
`,
});

/** How far the GPU's floats may be from the CPU's, of the levels they are worked out from. */
const SLACK = 1e-6;

/** A pixel's light (`lightOf`), and how far it may be from the CPU's. */
const WGSL_LIGHT = /* wgsl */ `
fn light_of(c: vec4f) -> vec2f {
${LEVELS}
  let parts = vec3f(0.3 * r, 0.59 * g, 0.11 * b);
  return vec2f(parts.x + parts.y + parts.z, ${SLACK} * dot(abs(parts), vec3f(1.0)));
}
`;

/**
 * A pixel's part in a spot (`markOf`): 2 may start a patch, 1 may grow
 * one, 0 neither, and 3 where the floats can't tell. For a pet, `values`
 * is the light a shine is over, and how far that may be off.
 */
const spotMark = (kind: Kind) => /* wgsl */ `
${WGSL_LIGHT}
fn part_of(how: f32, off: f32) -> u32 {
  if (how >= ${SPOT_LEAST.start} + off) { return 2u; }
  if (how > ${SPOT_LEAST.start} - off) { return 3u; }
  if (how >= ${SPOT_LEAST.grow} + off) { return 1u; }
  return select(0u, 3u, how > ${SPOT_LEAST.grow} - off);
}
fn mark(c: vec4f) -> u32 {
${
  kind === 'red'
    ? /* wgsl */ `
${LEVELS}
  // Its red level is the CPU's to the bit: rounded once in both.
  if (r < ${SPOT_LEAST.red}.0) { return 0u; }
  let rest = (g + b) / 2.0;
  let off = ${SLACK} * (abs(r) + abs(g) + abs(b));
  let over = r - rest * ${SPOT_LEAST.over};
  if (over < -off) { return 0u; }
  let part = part_of((r - rest) / max(1.0, r) / 0.6, off / max(1.0, r) + ${SLACK});
  return select(3u, part, part == 0u || over >= off);`
    : /* wgsl */ `
  let light = light_of(c);
  return part_of((light.x - values.x) / 70.0, (light.y + values.y) / 70.0 + ${SLACK});`
}
}
`;

type Marking = { box: PixelTest; marks: PackedPass; doubts: DoubtTest };

const markingOf = (kind: Kind): Marking => ({
  box: spotTest(kind),
  marks: {
    name: `red eye: marks (${kind})`,
    each: 16,
    code: `${spotMark(kind)}
fn packed(c: vec4f, at: vec2u) -> u32 { return mark(c); }`,
  },
  doubts: {
    name: `red eye: doubts (${kind})`,
    code: `${spotMark(kind)}
fn doubtful(c: vec4f, at: vec2u) -> bool { return mark(c) == 3u; }`,
  },
});

const MARKING: Record<Kind, Marking> = {
  red: markingOf('red'),
  pet: markingOf('pet'),
};

/*
 * The middle light, found among the floats' own bits: turned so that they
 * order as the numbers do, their highest twelve counted, the next twelve
 * of those in the middle's bin, and the last eight.
 */
const KEYS = /* wgsl */ `
${WGSL_LIGHT}
fn key_of(v: f32) -> u32 {
  let bits = bitcast<u32>(v);
  return select(bits | 0x80000000u, ~bits, bits >= 0x80000000u);
}
`;
const DIGITS: CountPass[] = [
  {
    name: 'light: first digit',
    bins: 4096,
    code: `${KEYS}
fn count(c: vec4f) { tally(key_of(light_of(c).x) >> 20u); }`,
  },
  {
    name: 'light: second digit',
    bins: 4096,
    values: ['before'],
    code: `${KEYS}
fn count(c: vec4f) {
  let key = key_of(light_of(c).x);
  if (key >> 20u == u32(values.before)) { tally((key >> 8u) & 4095u); }
}`,
  },
  {
    name: 'light: last digit',
    bins: 256,
    values: ['before'],
    code: `${KEYS}
fn count(c: vec4f) {
  let key = key_of(light_of(c).x);
  if (key >> 8u == u32(values.before)) { tally(key & 255u); }
}`,
  },
];

/** The number an ordered key is of (`key_of`). */
function numberOf(key: number): number {
  const bits = new Uint32Array(1);
  bits[0] = key >= 2 ** 31 ? key - 2 ** 31 : ~key;
  return new Float32Array(bits.buffer)[0];
}

/** The light a shine is over when the middle light is `middle` (`markOf`). */
const floorOf = (middle: number) => Math.max(SPOT_LEAST.shine, middle + 40);

/**
 * The area's middle light as the GPU's floats have it, and how far the
 * light a shine is over may be from the CPU's for it: 0 where that is the
 * least there is, whatever the middle is.
 */
async function middleOf(device: GPUDevice, input: Picture, area: PictureBox) {
  // The pixel in the middle, among those in the digits' bins so far.
  let place = (area.width * area.height) >> 1;
  let key = 0;
  for (const [i, pass] of DIGITS.entries()) {
    const counts = await runCountPass(device, pass, input, area, {
      before: key,
    });
    let bin = 0;
    while (place >= counts[bin]) place -= counts[bin++];
    key = key * counts.length + bin;
    // Too dark to matter: the last of its bin is.
    const last = (key + 1) * 2 ** (i ? 8 : 20) - 1;
    if (i < 2 && floorOf(numberOf(last) + 1) === SPOT_LEAST.shine) {
      return { middle: 0, off: 0 };
    }
  }
  const middle = numberOf(key);
  const off = 4 * SLACK * Math.max(1, Math.abs(middle));
  return {
    middle,
    off: floorOf(middle + off) === SPOT_LEAST.shine ? 0 : off,
  };
}

/** Which pixels' light is the middle one as far as the floats can tell (`values`: it, and how far it may be off), and which is surely below. */
const NEAR = /* wgsl */ `
${WGSL_LIGHT}
fn near(c: vec4f, middle: f32, off: f32) -> bool {
  let light = light_of(c);
  return abs(light.x - middle) <= light.y + off;
}
`;
const NEAR_COUNT: CountPass = {
  name: 'light: near the middle',
  bins: 2,
  values: ['middle', 'off'],
  code: `${NEAR}
fn count(c: vec4f) {
  if (near(c, values.middle, values.off)) { tally(1u); }
  else if (light_of(c).x < values.middle) { tally(0u); }
}`,
};
const NEAR_TEST: DoubtTest = {
  name: 'light: near the middle, listed',
  code: `${NEAR}
fn doubtful(c: vec4f, at: vec2u) -> bool { return near(c, values.x, values.y); }`,
};

/** A pixel's levels (0–255) as the CPU has them. */
const levelsOf = ([r, g, b]: readonly number[]) =>
  [r, g, b].map((v) => Math.fround(v * 255)) as [number, number, number];

/** The middle light to the CPU's own bit, from the colors of the pixels it may be; null when there are too many. */
async function exactMiddle(
  device: GPUDevice,
  input: Picture,
  area: PictureBox,
  middle: number,
  off: number,
): Promise<number | null> {
  const near = { middle, off };
  const [below, count] = await runCountPass(
    device,
    NEAR_COUNT,
    input,
    area,
    near,
  );
  if (count > MOST_DOUBTS) return null;
  const listed = await doubtsOf(
    device,
    input,
    count,
    NEAR_TEST,
    [middle, off],
    area,
  );
  const lights = Float32Array.from(listed ?? [], ({ values }) =>
    lightOf(...levelsOf(values)),
  ).sort();
  return lights[((area.width * area.height) >> 1) - below] ?? null;
}

/** The marks' doubts (3 in two bits) in a word, a bit each. */
const doubtsIn = (word: number) => word & (word >>> 1) & 0x55555555;

/** How many bits are set. */
function bitsIn(word: number): number {
  let count = 0;
  for (let left = word; left; left &= left - 1) count++;
  return count;
}

/** The marks in `box` (`at` in the area), those the floats could not decide left as they are, and how many those are. */
async function marksIn(
  device: GPUDevice,
  input: Picture,
  box: PictureBox,
  area: PictureBox,
  pass: PackedPass,
  values: readonly number[],
) {
  const { words, stride } = await packedIn(device, input, box, pass, values);
  let doubts = 0;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word) doubts += bitsIn(doubtsIn(word));
  }
  const marks: SpotMarks = {
    ...box,
    x: box.x - area.x,
    y: box.y - area.y,
    words,
    stride,
  };
  return { marks, doubts };
}

/** The smallest box holding both (either may be null). */
function union(a: PictureBox | null, b: PictureBox | null): PictureBox | null {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * The pupils in `area` of the picture, as `findPupils` finds them on the
 * CPU's own marks, and the middle light they are painted by.
 */
export async function pupilsOn(
  device: GPUDevice,
  input: Picture,
  area: PictureBox,
  settings: RedEyeSettings & { kind: Kind },
): Promise<{ pupils: Pupil[]; middle: number }> {
  const { kind } = settings;
  const passes = MARKING[kind];
  const { sure, maybe } = await testedBoxesOf(device, input, passes.box, [
    area.x,
    area.y,
    area.x + area.width,
    area.y + area.height,
  ]);
  // Nothing could start a patch: no pupil is found.
  if (!sure) return { pupils: [], middle: 0 };
  const box = union(sure, maybe) as PictureBox;
  const shortSide = Math.min(input.width, input.height);
  const light =
    kind === 'pet'
      ? await middleOf(device, input, area)
      : { middle: 0, off: 0 };
  const over = [floorOf(light.middle), light.off];
  const { marks, doubts } = await marksIn(
    device,
    input,
    box,
    area,
    passes.marks,
    over,
  );
  if (doubts) {
    // What decides them: the CPU's own middle light, then their colors.
    const middle =
      light.off && doubts <= MOST_DOUBTS
        ? await exactMiddle(device, input, area, light.middle, light.off)
        : light.middle;
    const listed =
      middle !== null && doubts <= MOST_DOUBTS
        ? await doubtsOf(device, input, doubts, passes.doubts, over, box)
        : null;
    if (middle === null || !listed)
      return pupilsRead(device, input, area, settings);
    light.middle = middle;
    const mark = markOf(kind, middle);
    for (const { x, y, values } of listed) {
      const at = x - box.x;
      const word = (y - box.y) * marks.stride + (at >> 4);
      const shift = (at & 15) * 2;
      marks.words[word] &= ~(3 << shift);
      marks.words[word] |= mark(...levelsOf(values)) << shift;
    }
  }
  return {
    pupils: findPupils(marks, shortSide, settings),
    middle: light.middle,
  };
}

/** The same with the whole area read, for a flat color on a spot's very edge. */
async function pupilsRead(
  device: GPUDevice,
  input: Picture,
  area: PictureBox,
  settings: RedEyeSettings & { kind: Kind },
) {
  const levels = await levelsIn(device, input, area);
  const whole = { ...area, x: 0, y: 0 };
  const { kind } = settings;
  const middle = kind === 'pet' ? middleLight(levels, area.width, whole) : 0;
  const marks = spotMarks(levels, area.width, whole, markOf(kind, middle));
  const shortSide = Math.min(input.width, input.height);
  return { pupils: findPupils(marks, shortSide, settings), middle };
}

/** `box` of the picture in levels (0–255). */
async function levelsIn(device: GPUDevice, input: Picture, box: PictureBox) {
  const levels = await floatsOf(device, input, box);
  for (let i = 0; i < levels.length; i++) levels[i] *= 255;
  return levels;
}

/** The boxes the eyes are painted in, or one round them all when that is less to read, or they are too many to read apart. */
function together(eyes: Eyes[]): Eyes[] {
  const one = eyes.reduce<PictureBox | null>(
    (all, { box }) => union(all, box),
    null,
  );
  if (!one) return [];
  const apart = boxesBytes(eyes.map(({ box }) => box));
  if (eyes.length <= 4096 && apart <= boxesBytes([one])) return eyes;
  return [{ box: one, pupils: eyes.flatMap(({ pupils }) => pupils) }];
}

export const gpuRedEye: GpuRenderer<typeof redEye.props> = async (
  input,
  { area, pupil, darken, type, catchlight },
  { device },
) => {
  const { width, height } = input;
  const bounds = redEyeBounds(width, height, {
    x: area.x * width,
    y: area.y * height,
    width: area.width * width,
    height: area.height * height,
  });
  if (bounds.width < 2 || bounds.height < 2) return input;
  const settings = { pupil, darken, kind: type as Kind, catchlight };
  const { pupils, middle } = await pupilsOn(device, input, bounds, settings);
  if (!pupils.length) return input;
  const eyes = together(eyesOf(pupils, bounds.width, bounds.height));
  const boxes = eyes.map(({ box }) => ({
    ...box,
    x: box.x + bounds.x,
    y: box.y + bounds.y,
  }));
  const parts = await floatsOfBoxes(device, input, boxes);
  parts.forEach((data, i) => {
    for (let k = 0; k < data.length; k++) data[k] *= 255;
    const { box } = eyes[i];
    paintEyes(data, box.width, [-box.x, -box.y], eyes[i], middle, settings);
    for (let k = 0; k < data.length; k++) data[k] /= 255;
  });
  return withParts(
    device,
    input,
    parts.map((data, i) => ({ box: boxes[i], data })),
  );
};
