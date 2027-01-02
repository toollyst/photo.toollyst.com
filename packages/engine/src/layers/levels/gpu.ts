import {
  isNeutralLevels,
  LEVELS_CHANNELS,
  levelsBounds,
  ownLevels,
} from '../../adjust/levels';
import { type CountPass, runCountPass } from '../../render/gpu/math/count';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { levels } from './spec';

/*
 * Worker only. Levels on the GPU (`adjust/levels.ts`): automatic levels
 * count the picture's 8-bit levels on the GPU as the 8-bit engine counts
 * them, then every channel goes through its levels in floats, past the
 * input points too (`levelCurve`).
 */

/** Red, green, blue and luma (`lumaLevel`) levels, 256 bins each. */
const HISTOGRAMS: CountPass = {
  name: 'levels histograms',
  bins: 4 * 256,
  code: /* wgsl */ `
fn count(color: vec4f) {
  let r = byte_of(color.r);
  let g = byte_of(color.g);
  let b = byte_of(color.b);
  tally(r);
  tally(256u + g);
  tally(512u + b);
  // lumaLevel: in whole numbers.
  tally(768u + (2126u * r + 7152u * g + 722u * b) / 10000u);
}
`,
};

/** Mirrors `levelOf` (`levelCurve`), levels as 0–1, nothing clipped. */
const LEVELS: PixelPass = {
  name: 'levels',
  values: [
    'from0',
    'to0',
    'from1',
    'to1',
    'from2',
    'to2',
    'low',
    'high',
    'power',
    'hold',
    // Each channel's own levels (`ownLevels`), before those of all.
    ...[0, 1, 2].flatMap((c) =>
      ['black', 'white', 'power', 'low', 'high'].map((end) => `${end}_${c}`),
    ),
  ],
  code: /* wgsl */ `
fn level_curve(t: f32, power: f32) -> f32 {
  if (t > 1.0) { return 1.0 + power * (t - 1.0); }
  // Odd round black; pow(0, y) is undefined in WGSL.
  return select(sign(t) * pow(abs(t), power), 0.0, t == 0.0);
}
fn through(v: f32, black: f32, white: f32, power: f32, low: f32, high: f32) -> f32 {
  let t = (v - black) / (white - black);
  let held = select(t, clamp(t, 0.0, 1.0), values.hold == 1.0);
  return low + (high - low) * level_curve(held, power);
}
fn level(v: f32, black: f32, white: f32) -> f32 {
  return through(v, black, white, values.power, values.low, values.high);
}
${[0, 1, 2]
  .map(
    (c) => `fn own${c}(v: f32) -> f32 {
  return through(v, values.black_${c}, values.white_${c}, values.power_${c}, values.low_${c}, values.high_${c});
}`,
  )
  .join('\n')}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(
    level(own0(color.r), values.from0, values.to0),
    level(own1(color.g), values.from1, values.to1),
    level(own2(color.b), values.from2, values.to2),
    color.a,
  );
}
`,
};

export const gpuLevels: GpuRenderer<typeof levels.props> = async (
  input,
  props,
  { device },
) => {
  let histograms: Uint32Array[] | null = null;
  if (props.auto) {
    const counts = await runCountPass(device, HISTOGRAMS, input);
    histograms = [0, 1, 2, 3].map((c) =>
      counts.subarray(c * 256, c * 256 + 256),
    );
  }
  const bounds = levelsBounds(props, histograms, input.width * input.height);
  if (isNeutralLevels(bounds, props)) return input;
  const values: Record<string, number> = {
    low: props.outputBlack / 255,
    high: props.outputWhite / 255,
    power: 1 / props.gamma,
    hold: props.hold ? 1 : 0,
  };
  LEVELS_CHANNELS.forEach((_, c) => {
    const own = ownLevels(props, c);
    values[`black_${c}`] = (own?.black ?? 0) / 255;
    values[`white_${c}`] = (own?.white ?? 255) / 255;
    values[`power_${c}`] = 1 / (own?.gamma ?? 1);
    values[`low_${c}`] = (own?.low ?? 0) / 255;
    values[`high_${c}`] = (own?.high ?? 255) / 255;
  });
  bounds.forEach(([from, to], c) => {
    values[`from${c}`] = from / 255;
    values[`to${c}`] = to / 255;
  });
  return runPixelPass(device, LEVELS, input, values);
};
