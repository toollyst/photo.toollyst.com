import { type DepthGrid, depthBlurMask } from '../../filters/blur-gallery';
import { layerSpecs } from '../../layers';
import { layerSchema } from '../../layers/define';
import { normalizeProps } from '../../schema';
import { takePixels } from '../gpu/aperture';
import { readAtMost } from '../gpu/by-work';
import { gpuDevice } from '../gpu/device';
import { forgetKeptDrawings } from '../gpu/paint/kept-drawings';
import { flowsWorked } from '../gpu/path-blur';
import {
  closePicture,
  emptyPool,
  floatsOf,
  type Picture,
  pictureBytes,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import { forgetModelAnswers } from '../models/model-answers';
import { gpuContext, gpuLayer } from './bench';
import { depthOfFloats, EXACT_PICTURES } from './bench-exact';
import { meterDevice } from './bench-memory';
import { pictureOf } from './bench-pictures';
import { watchSubmits } from './bench-submits';
import { timeRuns } from './bench-timing';

/*
 * Worker only. The Lens, Lens by depth and Path blurs held to their pure
 * functions worked out on the CPU (`bench-exact.ts`), and timed (E-20):
 * what gpu-lens.spec.ts runs by name (`bench-gates.ts`).
 */

type Props = Record<string, unknown>;

/** The blur layer's values as the layer reads them, `given` over their defaults. */
const propsOf = (given: Props) =>
  normalizeProps(layerSchema(layerSpecs.blur), given) as Props;

/** An even number from 0 to 1 for a place, always the same. */
function noise(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** What is drawn: slopes with grain, a band of it see-through, and what is asked for over it. */
type Drawn = {
  width: number;
  height: number;
  /** Points this bright (1 is white), white and orange, in the middle and at the edges. */
  spots?: number;
  /** Its upper third white, all of it 1. */
  sky?: boolean;
};

/** Where the bright points are. */
const spotsOf = ({ width, height }: Drawn): [number, number][] => [
  [Math.floor(width * 0.3), Math.floor(height * 0.4)],
  [Math.floor(width * 0.62), Math.floor(height * 0.7)],
  [0, Math.floor(height / 2)],
  [width - 1, height - 1],
];

function draw(given: Drawn): Float32Array<ArrayBuffer> {
  const { width, height, spots = 0, sky = false } = given;
  const out = new Float32Array(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const u = x / width;
      const v = y / height;
      if (sky && v < 1 / 3) {
        out.fill(1, i, i + 4);
        continue;
      }
      out[i] = 0.6 * u + 0.4 * noise(x, y, 1);
      out[i + 1] = 0.6 * v + 0.4 * noise(x, y, 2);
      out[i + 2] = 0.6 * (1 - u) + 0.4 * noise(x, y, 3);
      out[i + 3] =
        u > 0.55 && u < 0.75 ? Math.max(0, noise(x, y, 4) * 1.2 - 0.2) : 1;
    }
  }
  if (spots) {
    spotsOf(given).forEach(([x, y], k) => {
      const color =
        k % 2 ? [spots, spots / 2, spots / 9] : [spots, spots, spots];
      out.set([...color, 1], (y * width + x) * 4);
    });
  }
  return out;
}

/** A blur of a drawn picture: the layer's values, and a preview's scale. */
export type LensCase = Drawn & {
  given: Props;
  scale?: number;
  /**
   * Where the CPU's own floats give no one answer (light 65,504 times
   * white followed along a bend): each float a finite one, and past this
   * many pixels from every bright point nothing of it.
   */
  reach?: number;
  /** A lens's pixels taken so, whatever the adapter (`takePixels`): else as it does. */
  taking?: 'shared' | 'direct';
  /** A submit's most reads (`readAtMost`), so it is cut in bands as a large picture is. */
  reads?: number;
};

export type LensApart = {
  /** The farthest a float is from the CPU's, of the limit: 1/4096, or as much of a value past 1. */
  worst: number;
  /** Floats past the limit, of all of them, and where the farthest is. */
  past: number;
  floats: number;
  at: { x: number; y: number; channel: number; got: number; want: number };
  finite: boolean;
  /** Pixels within a millionth of a step (the highlights' level, a depth with no transition), where a float's rounding decides. */
  steps: number;
};

/** The result on the GPU, as floats. */
async function blurred(
  device: GPUDevice,
  given: Drawn & { given: Props; scale?: number },
) {
  const { width, height, scale = 1 } = given;
  const source = draw(given);
  const layer = gpuLayer('blur', propsOf(given.given));
  if (!layer) throw new Error('The blur has no GPU renderer.');
  const input = pictureOfFloats(device, width, height, source);
  const output = await layer(
    input,
    gpuContext(device, null, scale, { width, height }),
  );
  const made = await floatsOf(device, output);
  if (output !== input) closePicture(device, output);
  closePicture(device, input);
  return { source, made };
}

/** How many pixels of `source` lie on a step of the settings (`LensApart`). */
async function onSteps(
  props: Props,
  source: Float32Array,
  { width, height, sky = false }: Drawn,
): Promise<number> {
  let count = 0;
  if (props.method === 'path') return count;
  if (Number(props.highlights) > 0) {
    const linear = (v: number) =>
      v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const level = Number(props.highlightLevel) / 255;
    // White is told apart from its level by the CPU's own rounding, kept.
    const from = sky ? Math.ceil(height / 3) * width * 4 : 0;
    for (let i = from; i < source.length; i += 4) {
      const y =
        (0.2126 * linear(source[i]) +
          0.7152 * linear(source[i + 1]) +
          0.0722 * linear(source[i + 2])) *
        source[i + 3];
      if (Math.abs(y - level) < 1e-6 * level) count++;
    }
  }
  if (props.method === 'depth' && Number(props.depthFade) === 0) {
    const depth: DepthGrid = await depthOfFloats(source, width, height);
    const [least, most] = [-1e-4, 1e-4].map((by) =>
      depthBlurMask(depth, width, height, {
        focus: Number(props.focalDepth),
        range: Number(props.depthRange) + by,
        fade: 0,
      }),
    );
    for (let p = 0; p < least.length; p++) if (least[p] !== most[p]) count++;
  }
  return count;
}

/** One case on the GPU against the CPU. */
async function lensCheck(given: LensCase): Promise<LensApart> {
  const { width, height, scale = 1, reach } = given;
  const device = await gpuDevice();
  takePixels(given.taking ?? null);
  readAtMost(given.reads ?? null);
  const { source, made } = await blurred(device, given).finally(() => {
    takePixels(null);
    readAtMost(null);
  });
  const props = propsOf(given.given);
  const without = { ...given, spots: 0 };
  const want = await EXACT_PICTURES.blur.picture(
    props,
    reach === undefined ? source : draw(without),
    width,
    height,
    null,
    scale,
  );
  const near = (x: number, y: number) =>
    reach !== undefined &&
    spotsOf(given).some(([u, v]) => Math.hypot(x - u, y - v) <= reach);
  const out: LensApart = {
    worst: 0,
    past: 0,
    floats: made.length,
    at: { x: 0, y: 0, channel: 0, got: 0, want: 0 },
    finite: made.every(Number.isFinite),
    steps: await onSteps(props, source, given),
  };
  for (let i = 0; i < made.length; i++) {
    const x = (i >> 2) % width;
    const y = Math.floor((i >> 2) / width);
    // A clear pixel has no color to tell: a picture given back keeps its own.
    const alpha = i | 3;
    if (near(x, y) || (i < alpha && !made[alpha] && !want[alpha])) continue;
    const apart =
      (Math.abs(made[i] - want[i]) / Math.max(1, Math.abs(want[i]))) * 4096;
    if (!(apart <= 1)) out.past++;
    if (!(apart <= out.worst)) {
      out.worst = apart;
      out.at = { x, y, channel: i & 3, got: made[i], want: want[i] };
    }
  }
  return out;
}

/** What is timed: the layer's values on the bench's photo, at a size and scale. */
type LensTime = {
  given: Props;
  width: number;
  height: number;
  scale?: number;
  runs?: number;
  warmups?: number;
};

/** What a run kept that the next would use: the path's flow, the model's map. */
function forget() {
  forgetKeptDrawings();
  forgetModelAnswers();
}

/**
 * The layer timed on the GPU, its picture there already and nothing kept
 * of the run before; then, run again, its longest submit (`runs` times),
 * the bytes it reads back, and the most it holds besides its input and
 * its result.
 */
async function lensTime({
  given,
  width,
  height,
  scale = 1,
  runs = 3,
  warmups = 1,
}: LensTime) {
  const device = await gpuDevice();
  const layer = gpuLayer('blur', propsOf(given));
  if (!layer) throw new Error('The blur has no GPU renderer.');
  const input = pictureOfBitmap(device, pictureOf(width, height));
  const context = gpuContext(device, null, scale, { width, height });
  const run = async () => {
    const out = await layer(input, context);
    await device.queue.onSubmittedWorkDone();
    return out;
  };
  const after = async (out: Picture) => {
    if (out !== input) closePicture(device, out);
    // The box of what was just kept is still being measured: let it end.
    await device.queue.onSubmittedWorkDone();
    forget();
  };
  await device.queue.onSubmittedWorkDone();
  forget();
  try {
    const timing = await timeRuns(run, { runs, warmups, after });
    const longest: number[] = [];
    let seen = { submits: 0, readBytes: 0 };
    for (let k = 0; k < runs; k++) {
      const watch = watchSubmits(device);
      const out = await run();
      const { longest: ms, ...rest } = await watch.stop();
      longest.push(ms);
      seen = rest;
      await after(out);
    }
    emptyPool();
    const meter = meterDevice(device);
    const out = await run();
    const { peakBytes } = meter.read();
    meter.stop();
    const heldBytes = peakBytes - (out === input ? 0 : pictureBytes(out));
    await after(out);
    return { timing, longest, ...seen, heldBytes };
  } finally {
    closePicture(device, input);
  }
}

/**
 * Blurs one after another of one picture (or, where a step says so,
 * another size of it), nothing forgotten between them, as while a slider
 * is dragged: the bytes each reads back and the flows it works out.
 */
async function lensAgain(
  steps: { given: Props; width: number; height: number }[],
) {
  const device = await gpuDevice();
  forget();
  const inputs = new Map<string, Picture>();
  const out: { readBytes: number; flows: number }[] = [];
  try {
    for (const { given, width, height } of steps) {
      const size = `${width}x${height}`;
      const input =
        inputs.get(size) ??
        pictureOfFloats(device, width, height, draw({ width, height }));
      inputs.set(size, input);
      const layer = gpuLayer('blur', propsOf(given));
      if (!layer) throw new Error('The blur has no GPU renderer.');
      const flows = flowsWorked();
      const watch = watchSubmits(device);
      const made = await layer(
        input,
        gpuContext(device, null, 1, { width, height }),
      );
      const { readBytes } = await watch.stop();
      if (made !== input) closePicture(device, made);
      out.push({ readBytes, flows: flowsWorked() - flows });
    }
    return out;
  } finally {
    for (const input of inputs.values()) closePicture(device, input);
    forget();
  }
}

/** The lens and path blurs' hooks, by name, for `bench-gates.ts`. */
export const LENS_GATES = {
  /** The most pixels a side a picture on this GPU has. */
  'lens-side': async () => (await gpuDevice()).limits.maxTextureDimension2D,
  'lens-check': lensCheck,
  'lens-again': lensAgain,
  'lens-time': lensTime,
};
