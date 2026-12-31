import {
  type GainMapNumbers,
  gainNumbers,
  LIGHT_BINS,
  LIGHT_FROM,
  LIGHT_STEPS,
} from '../../codecs/gain-map';
import type { GainPlace } from '../../codecs/gain-map-place';
import type { RgbSpaceId } from '../../color/profiles';
import { inverse, type Mat3 } from '../../core/color/color-space';
import { HDR_CEILING, WGSL_SDR_LIGHT } from '../../core/sdr-curve';
import { rgbConversion } from '../../layers/convert-profile/linear';
import { type CountPass, runCountPass } from './math/count';
import { type PixelPass, runPixelPass, WGSL_COLOR } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. An HDR photo's light past white on the GPU: its SDR picture
 * (`core/sdr-curve.ts`), how much light it has (counted by brightness),
 * the gain map of it, and a file's gain map put on its front picture
 * (`codecs/gain-map.ts` says how; the same arithmetic, in WGSL).
 *
 * The numbers may be another space's (Convert to profile, for a file):
 * the light is measured as sRGB's all the same, so the file in Display P3
 * and the one in sRGB are one picture, and the share taken of it is taken
 * in the space's own light.
 */

const MATRIX = [0, 1, 2].flatMap((row) => [0, 1, 2].map((c) => `m${row}${c}`));
/** What says the numbers' space: `gamma` its curve's (0: sRGB's), the matrix its light to sRGB's. */
const SPACE_VALUES = ['gamma', ...MATRIX];

function spaceValues(space: RgbSpaceId): Record<string, number> {
  const { matrix, gamma } = rgbConversion(space, 'relative');
  const back = inverse(matrix);
  return {
    gamma: gamma === null || space === 'srgb' ? 0 : 1 / gamma,
    ...Object.fromEntries(
      MATRIX.map((name, i) => [
        name,
        space === 'srgb' ? +(i % 4 === 0) : back[i],
      ]),
    ),
  };
}

const WGSL_SPACE = /* wgsl */ `
${WGSL_SDR_LIGHT}
fn light_of(c: vec3f) -> vec3f {
  if (values.gamma > 0.0) {
    return vec3f(signed_pow(c.r, values.gamma), signed_pow(c.g, values.gamma), signed_pow(c.b, values.gamma));
  }
  return vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b));
}
fn numbers_of(l: vec3f) -> vec3f {
  if (values.gamma > 0.0) {
    let p = 1.0 / values.gamma;
    return vec3f(signed_pow(l.r, p), signed_pow(l.g, p), signed_pow(l.b, p));
  }
  return vec3f(encoded_of(l.r), encoded_of(l.g), encoded_of(l.b));
}
/** The brightest channel, of sRGB's light. */
fn brightest(l: vec3f) -> f32 {
  let r = dot(l, vec3f(values.m00, values.m01, values.m02));
  let g = dot(l, vec3f(values.m10, values.m11, values.m12));
  let b = dot(l, vec3f(values.m20, values.m21, values.m22));
  return max(r, max(g, b));
}
`;

const SDR_PASS: PixelPass = {
  name: 'sdr picture',
  values: SPACE_VALUES,
  code: /* wgsl */ `
${WGSL_SPACE}
fn pixel(color: vec4f) -> vec4f {
  let l = light_of(color.rgb);
  let most = brightest(l);
  let shown = sdr_light(most);
  if (shown == most) { return color; }
  return vec4f(numbers_of(l * (shown / most)), color.a);
}
`,
};

/**
 * An HDR photo's picture as an SDR screen and every file of up to 16 bits
 * shows it: its light past white pressed in under white. A new picture;
 * `picture`, its numbers in `space`, is left to the caller.
 */
export const sdrPicture = (
  device: GPUDevice,
  picture: Picture,
  space: RgbSpaceId = 'srgb',
): Picture => runPixelPass(device, SDR_PASS, picture, spaceValues(space));

const LIGHT_PASS: CountPass = {
  name: 'light counted',
  bins: LIGHT_BINS,
  values: SPACE_VALUES,
  code: /* wgsl */ `
${WGSL_COLOR}
${WGSL_SPACE}
fn count(color: vec4f) {
  // What does not show has no light.
  let most = select(0.0, brightest(light_of(color.rgb)), color.a > 0.0);
  if (!(most > 0.0)) { tally(0u); return; }
  let step = ceil((log2(most) - ${LIGHT_FROM.toFixed(1)}) * ${LIGHT_STEPS.toFixed(1)} - 0.001);
  tally(u32(clamp(step, 0.0, ${(LIGHT_BINS - 1).toFixed(1)})));
}
`,
};

/** How many of the picture's pixels are how bright (`lightBin`). */
export const lightCounts = (
  device: GPUDevice,
  picture: Picture,
  space: RgbSpaceId = 'srgb',
): Promise<Uint32Array> =>
  runCountPass(device, LIGHT_PASS, picture, undefined, spaceValues(space));

const GAIN_PASS: PixelPass = {
  name: 'gain map',
  values: [...SPACE_VALUES, 'low', 'range'],
  code: /* wgsl */ `
${WGSL_SPACE}
fn pixel(color: vec4f) -> vec4f {
  let most = min(brightest(light_of(color.rgb)), ${HDR_CEILING});
  var stops = 0.0;
  if (most > 0.0) { stops = log2(most / sdr_light(most)); }
  let gain = clamp((stops - values.low) / values.range, 0.0, 1.0);
  return vec4f(gain, gain, gain, 1.0);
}
`,
};

/** The gain map of an HDR picture, its numbers in `space`, and how it is read: the same size, gray. The picture given is new. */
export async function gainPicture(
  device: GPUDevice,
  picture: Picture,
  space: RgbSpaceId = 'srgb',
  counts?: Uint32Array,
): Promise<{ gain: Picture; numbers: GainMapNumbers }> {
  const numbers = gainNumbers(
    counts ?? (await lightCounts(device, picture, space)),
  );
  const [low] = numbers.min;
  const gain = runPixelPass(device, GAIN_PASS, picture, {
    ...spaceValues(space),
    low,
    range: numbers.max[0] - low,
  });
  return { gain, numbers };
}

const CHANNELS = ['r', 'g', 'b'];
const OF_CHANNEL = ['low', 'high', 'power', 'base', 'other'];
const PLACE = ['pa', 'pb', 'pc', 'pd', 'pe', 'pf'];
const TO = MATRIX.map((name) => `to_${name}`);
const FROM = MATRIX.map((name) => `from_${name}`);

const three = (name: string) =>
  `vec3f(${CHANNELS.map((c) => `values.${name}_${c}`).join(', ')})`;
const matrix = (names: string[]) =>
  `transpose(mat3x3f(${names.map((name) => `values.${name}`).join(', ')}))`;

const GAINED_PASS: PixelPass = {
  name: 'gain map put on',
  values: [
    ...OF_CHANNEL.flatMap((name) => CHANNELS.map((c) => `${name}_${c}`)),
    ...PLACE,
    ...TO,
    ...FROM,
  ],
  pictures: ['gain'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let at = (vec2f(here) + 0.5) / vec2f(textureDimensions(output));
  let place = vec2f(
    values.pa * at.x + values.pb * at.y + values.pc,
    values.pd * at.x + values.pe * at.y + values.pf,
  );
  let held = clamp(sample_at(gain, place * vec2f(textureDimensions(gain)) - 0.5).rgb, vec3f(0.0), vec3f(1.0));
  // pow(0, p) is undefined in WGSL.
  let shaped = select(pow(held, ${three('power')}), vec3f(0.0), held == vec3f(0.0));
  let stops = mix(${three('low')}, ${three('high')}, shaped);
  let base = ${three('base')};
  let other = ${three('other')};
  // Nothing put on: the front picture's own numbers.
  if (all(stops == vec3f(0.0)) && all(base == other)) { return color; }
  let own = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  let lit = (${matrix(TO)} * own + base) * exp2(stops) - other;
  let l = ${matrix(FROM)} * lit;
  return vec4f(encoded_of(l.r), encoded_of(l.g), encoded_of(l.b), color.a);
}
`,
};

const named = (names: string[], m: Mat3) =>
  Object.fromEntries(names.map((name, i) => [name, m[i]]));

/**
 * A front picture with its gain map put on in full: the other, HDR,
 * picture. `gain` may be of another size and turned another way (`place`);
 * `toSpace` brings linear sRGB to the colors whose light the gains are of.
 * A new picture; both are left to the caller.
 */
export function gainedPicture(
  device: GPUDevice,
  front: Picture,
  gain: Picture,
  numbers: GainMapNumbers,
  place: GainPlace,
  toSpace: Mat3,
): Picture {
  const lists = [
    numbers.min,
    numbers.max,
    numbers.gamma.map((gamma) => 1 / gamma),
    numbers.baseOffset,
    numbers.alternateOffset,
  ];
  return runPixelPass(
    device,
    GAINED_PASS,
    front,
    {
      ...Object.fromEntries(
        OF_CHANNEL.flatMap((name, k) =>
          CHANNELS.map((c, i) => [`${name}_${c}`, lists[k][i]]),
        ),
      ),
      ...Object.fromEntries(PLACE.map((name, i) => [name, place[i]])),
      ...named(TO, toSpace),
      ...named(FROM, inverse(toSpace)),
    },
    { pictures: { gain } },
  );
}
