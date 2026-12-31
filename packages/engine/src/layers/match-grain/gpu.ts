import {
  type GrainMove,
  grainMoves,
  NOISY,
  noiseOfSizes,
} from '../../filters/composite';
import { WGSL_TRIG } from '../../render/gpu/math/trig';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, floatsOf, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import type { matchGrain } from './spec';

/*
 * Worker only. Match Grain on the GPU (`render.ts`, `filters/composite.ts`):
 * each picture's noise read as `noiseLevel` reads it (Immerkær's mask at
 * every other pixel each way, where the 3 × 3 round it is opaque), its
 * sizes worked out in a pass and the evenest of them found on the CPU,
 * unrounded; then the same grain (the same hash for a seed and a place)
 * added, or the 3 × 3 mean mixed in, in floats.
 */

/**
 * Immerkær's mask's size in levels for each channel at every other pixel
 * each way (x = 2i + 1, y = 2j + 1, inside the edge), in red, green and
 * blue; less than 0 where the 3 × 3 round it isn't opaque (as a byte rounds
 * it) or it is cut off at white or black.
 */
const SIZES: PixelPass = {
  name: 'grain sizes',
  values: [],
  code: /* wgsl */ `
fn level_at(p: vec2i) -> vec4f {
  return textureLoad(input, vec2u(p), 0) * 255.0;
}
fn pixel(color: vec4f) -> vec4f {
  let at = vec2i(here) * 2 + 1;
  var solid = 1.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      if (level_at(at + vec2i(dx, dy)).a < 254.5) { solid = 0.0; }
    }
  }
  let corners = level_at(at + vec2i(-1, -1)) + level_at(at + vec2i(1, -1)) +
    level_at(at + vec2i(-1, 1)) + level_at(at + vec2i(1, 1));
  let sides = level_at(at + vec2i(0, -1)) + level_at(at + vec2i(-1, 0)) +
    level_at(at + vec2i(1, 0)) + level_at(at + vec2i(0, 1));
  let own = level_at(at).rgb;
  let size = abs(corners.rgb - 2.0 * sides.rgb + 4.0 * own);
  let uncut = (own >= vec3f(1.5)) & (own <= vec3f(253.5)) & vec3<bool>(solid == 1.0);
  return vec4f(select(vec3f(-1.0), size, uncut), 1.0);
}
`,
};

/** Each channel's noise σ in levels (`noiseLevel`), red, green and blue. */
async function noiseOf(device: GPUDevice, picture: Picture) {
  const across = Math.floor((picture.width - 1) / 2);
  const down = Math.floor((picture.height - 1) / 2);
  if (across < 1 || down < 1) return [0, 0, 0];
  const sizes = runPixelPass(
    device,
    SIZES,
    picture,
    {},
    { width: across, height: down },
  );
  const data = await floatsOf(device, sizes);
  closePicture(device, sizes);
  return [0, 1, 2].map((c) =>
    noiseOfSizes(
      Float32Array.from({ length: across * down }, (_, i) => data[i * 4 + c]),
      across,
    ),
  );
}

/**
 * Per channel: `mode` 0 does nothing, 1 adds grain of σ `k` (0–1), 2
 * mixes in the 3 × 3 mean (of opaque neighbors) by `k`; `salt` the
 * channel's grain (`grainAt`'s, doubled and made whole as `gaussian`
 * makes it; the second number is the next).
 */
const GRAIN: PixelPass = {
  name: 'match grain',
  values: [
    'mode0',
    'mode1',
    'mode2',
    'k0',
    'k1',
    'k2',
    'salt0',
    'salt1',
    'salt2',
    'noise0',
    'noise1',
    'noise2',
  ],
  code: /* wgsl */ `
${WGSL_TRIG}
// \`filters/composite.ts\`'s \`mixed\` (lowbias32).
fn mixed(value: u32) -> u32 {
  var h = value;
  h ^= h >> 16u;
  h *= 0x7feb352du;
  h ^= h >> 15u;
  h *= 0x846ca68bu;
  h ^= h >> 16u;
  return h;
}
fn unit_at(x: u32, y: u32, salt: u32) -> f32 {
  return f32(mixed(mixed(mixed(salt) ^ x) ^ y)) / 4294967296.0;
}
fn normal_at(x: u32, y: u32, salt: f32) -> f32 {
  let doubled = u32(salt);
  let u = max(1e-9, unit_at(x, y, doubled));
  let v = unit_at(x, y, doubled + 1u);
  return sqrt(-2.0 * log(u)) * sin_cos_turns(v).y;
}
fn mean_at(c: u32) -> f32 {
  let size = vec2i(textureDimensions(input));
  var sum = 0.0;
  var weight = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let p = vec2i(here) + vec2i(dx, dy);
      if (any(p < vec2i(0)) || any(p >= size)) { continue; }
      let n = textureLoad(input, vec2u(p), 0);
      sum += n[c] * n.a;
      weight += n.a;
    }
  }
  return sum / weight;
}
fn moved(v: f32, c: u32, mode: f32, k: f32, salt: f32, noise: f32) -> f32 {
  if (mode == 1.0) { return v + k * normal_at(here.x, here.y, salt); }
  if (mode == 2.0) {
    let off = mean_at(c) - v;
    return v + off * k * (1.0 - smoothstep(${NOISY[0]}, ${NOISY[1]}.0, abs(off) / noise));
  }
  return v;
}
fn pixel(color: vec4f) -> vec4f {
  if (color.a == 0.0) { return color; }
  return vec4f(
    moved(color.r, 0u, values.mode0, values.k0, values.salt0, values.noise0),
    moved(color.g, 1u, values.mode1, values.k1, values.salt1, values.noise1),
    moved(color.b, 2u, values.mode2, values.k2, values.salt2, values.noise2),
    color.a,
  );
}
`,
};

/** A move as `GRAIN`'s mode, amount and noise (σs from levels to 0–1). */
const modeOf = (move: GrainMove) =>
  !move
    ? [0, 0, 1]
    : 'add' in move
      ? [1, move.add / 255, 1]
      : [2, move.soften, move.noise / 255];

/** Off a layer there is no background to match: the input as it is. */
export const gpuMatchGrain: GpuRenderer<typeof matchGrain.props> = async (
  input,
  props,
  { device, under },
) => {
  const amount = props.amount / 100;
  if (!under || amount <= 0) return input;
  const background = sizedPicture(device, under, input.width, input.height);
  const own = await noiseOf(device, input);
  const theirs = await noiseOf(device, background);
  if (background !== under) closePicture(device, background);
  const moves = grainMoves(own, theirs, amount);
  if (!moves.some(Boolean)) return input;
  const values: Record<string, number> = {};
  moves.forEach((move, c) => {
    const [mode, k, noise] = modeOf(move);
    values[`mode${c}`] = mode;
    values[`k${c}`] = k;
    values[`noise${c}`] = noise;
    // `gaussian`'s salt for its first number, made whole as `mixed` makes it.
    values[`salt${c}`] = ((props.seed * 31 + c) * 2) >>> 0;
  });
  return runPixelPass(device, GRAIN, input, values);
};
