import { isNeutralLevels, levelsBounds } from '../../adjust/levels';
import { type CountPass, runCountPass } from '../../render/gpu/math/count';
import type { GpuPoint } from '../../render/gpu/math/fused';
import { type PixelPass, type PointOp, runPoint } from '../../render/gpu/pass';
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
  ],
  code: /* wgsl */ `
fn level_curve(t: f32) -> f32 {
  if (t > 1.0) { return 1.0 + values.power * (t - 1.0); }
  // Odd round black; pow(0, y) is undefined in WGSL.
  return select(sign(t) * pow(abs(t), values.power), 0.0, t == 0.0);
}
fn level(v: f32, black: f32, white: f32) -> f32 {
  let t = (v - black) / (white - black);
  return values.low + (values.high - values.low) * level_curve(t);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(
    level(color.r, values.from0, values.to0),
    level(color.g, values.from1, values.to1),
    level(color.b, values.from2, values.to2),
    color.a,
  );
}
`,
};

type Props = Parameters<GpuPoint<typeof levels.props>>[0];

/** The levels pass for these bounds, or 'same'. */
function levelsOp(
  props: Props,
  histograms: Uint32Array[] | null,
  pixels: number,
): PointOp | 'same' {
  const bounds = levelsBounds(props, histograms, pixels);
  if (isNeutralLevels(bounds, props)) return 'same';
  const values: Record<string, number> = {
    low: props.outputBlack / 255,
    high: props.outputWhite / 255,
    power: 1 / props.gamma,
  };
  bounds.forEach(([from, to], c) => {
    values[`from${c}`] = from / 255;
    values[`to${c}`] = to / 255;
  });
  return { pass: LEVELS, values };
}

/** Set levels; automatic ones count the picture first, so have none. */
export const levelsPoint: GpuPoint<typeof levels.props> = (
  props,
  { width, height },
) => (props.auto ? null : levelsOp(props, null, width * height));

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
  const op = levelsOp(props, histograms, input.width * input.height);
  return op === 'same' ? input : runPoint(device, op, input);
};
