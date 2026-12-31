import { toLinearSigned, toSrgbSigned } from '../core/color/color-space';
import type { Size } from '../core/types';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { type HueSettings, hueColor } from '../layers/hue/color';
import { shapeDrawing } from '../layers/shape/gpu';
import { blendIfOf, layerStyle } from '../layers/style';
import { normalizeProps } from '../schema';
import { assetPixels } from './assets';
import { CoverCanvas } from './drawing';
import { ExactDrawing } from './drawing-exact';
import {
  exactBlendIf,
  exactBlur,
  exactFaded,
  exactLinear,
  exactLuminance,
} from './exact';
import { type MaskValues, maskShape } from './mask/mask';
import type { StepJob } from './protocol';
import { exactStyled, over } from './style-exact';

/*
 * Worker only. A photo's steps worked out exactly, in floats on the CPU,
 * from the parts the GPU's are each held to (`exact.ts`, `drawing-exact.ts`,
 * `style-exact.ts`): what the whole pipeline should give where the 8-bit
 * engine's result (a G3 golden) is wrong (`scene-exact` in
 * `bench-gates.ts`, gpu-golden.spec.ts). As the pipeline lays them: a
 * step's layers on the picture, a board's steps on a clear picture of
 * its own (and a board in it on one of its own), then laid on the picture
 * through its mask, style and Blend If, at its opacity and blend. The
 * layers it knows are those the G3 scenes hold: shapes, Exposure, Hue,
 * boards; masks: none, a shape (ellipse, rectangle), a linear gradient, a
 * clipping layer (its shape or brightness). Slow; for checks only.
 */

type Floats = Float32Array;
type Props = Record<string, unknown>;

const propsOf = (kind: string, given: Props): Props => {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  return normalizeProps(layerSchema(spec), given) as Props;
};

const clear = ({ width, height }: Size) => new Float32Array(width * height * 4);

/** Each color through `change`, straight, alpha kept. */
function eachColor(
  picture: Floats,
  change: (rgb: number[]) => number[],
): Floats {
  const out = new Float32Array(picture.length);
  for (let i = 0; i < picture.length; i += 4) {
    out.set(change([picture[i], picture[i + 1], picture[i + 2]]), i);
    out[i + 3] = picture[i + 3];
  }
  return out;
}

/** Exposure (`adjust/exposure.ts`) in linear light, in floats: nothing clipped, odd round 0. */
function exposed(picture: Floats, props: Props): Floats {
  const gain = 2 ** Number(props.exposure);
  const offset = Number(props.offset);
  const power = 1 / Math.max(0.01, Number(props.gamma));
  return eachColor(picture, (rgb) =>
    rgb.map((v) => {
      const light = toLinearSigned(v) * gain + offset;
      return toSrgbSigned(Math.sign(light) * Math.abs(light) ** power);
    }),
  );
}

/** A layer's own picture, as its renderer gives it: a drawing alone, or its input changed. */
async function layerPicture(
  kind: string,
  props: Props,
  input: Floats,
  size: Size,
): Promise<Floats> {
  switch (kind) {
    case 'shape': {
      const drawing = await shapeDrawing(size, props as never, {
        picture: assetPixels,
      });
      const sink = new ExactDrawing(size.width, size.height);
      drawing(sink, new CoverCanvas(size.width, size.height));
      return sink.finish();
    }
    case 'exposure':
      return exposed(input, props);
    case 'hue':
      return eachColor(input, (rgb) =>
        hueColor(rgb, props as unknown as HueSettings),
      );
    default:
      throw new Error(`No exact picture for the layer "${kind}".`);
  }
}

/** Where a layer shows (in the alpha), or null: everywhere. */
async function maskOf(
  props: Props,
  size: Size,
  clips: StepJob['clips'],
): Promise<Floats | null> {
  const values = props as unknown as MaskValues;
  const { width, height } = size;
  let mask: Floats;
  switch (values.mask) {
    case 'none':
      return null;
    case 'linear': {
      const { x1, y1, x2, y2 } = values.maskLine;
      mask = exactLinear(width, height, {
        x1: x1 * width,
        y1: y1 * height,
        x2: x2 * width,
        y2: y2 * height,
      });
      break;
    }
    case 'layer': {
      const jobs = clips?.[values.maskLayer];
      if (!jobs?.length) throw new Error('No layer to clip by.');
      const drawn = await exactSteps(clear(size), jobs, size);
      mask = values.maskLuminance ? exactLuminance(drawn) : drawn;
      break;
    }
    case 'rect':
    case 'ellipse': {
      // The shape as the canvas draws it, taken up as it is.
      const canvas = await maskShape(
        values,
        size,
        async () => {
          throw new Error('A shape mask reads no picture.');
        },
        () => {},
      );
      if (!canvas) return null;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is not available.');
      const bytes = context.getImageData(0, 0, width, height).data;
      mask = Float32Array.from(bytes, (v) => v / 255);
      break;
    }
    default:
      throw new Error(`No exact mask "${values.mask}".`);
  }
  const feather = values.mask === 'linear' ? 0 : Number(values.maskFeather);
  if (feather > 0) {
    mask = exactBlur(
      mask,
      width,
      height,
      (Math.min(width, height) * feather) / 200,
    );
  }
  if (values.maskInvert) {
    for (let i = 3; i < mask.length; i += 4) mask[i] = 1 - mask[i];
  }
  return mask;
}

/**
 * `top` laid on `below` as a pixel layer is (`blendPictures`): an overlay
 * (a drawing) always over what is under it, another layer replacing it at
 * full strength, Normal; through `mask` at `opacity` and its blend.
 */
function laid(
  below: Floats,
  top: Floats,
  props: Props,
  overlay: boolean,
  mask: Floats | null,
  size: Size,
): Floats {
  const opacity = Number(props.opacity);
  const blend = String(props.blend);
  if (!overlay && !mask && opacity >= 100 && blend === 'source-over') {
    return top;
  }
  const on = (data: Floats) => ({ data, ...size });
  if (!mask) return over(on(below), on(top), opacity, blend).data;
  const shown =
    overlay || blend !== 'source-over'
      ? over(on(below), on(top), 100, blend).data
      : top;
  return exactFaded(below, shown, mask, opacity);
}

/** One step's layers on `input`. */
async function stepOn(
  input: Floats,
  job: StepJob,
  size: Size,
): Promise<Floats> {
  let current = input;
  for (const layer of job.layers) {
    const spec = getLayerSpec(layer.kind);
    if (!spec) throw new Error(`Unknown layer "${layer.kind}".`);
    // An output layer (the file's settings) leaves the pixels as they are.
    if (spec.role === 'output') continue;
    const props = propsOf(layer.kind, layer.props);
    const own = await layerPicture(layer.kind, props, current, size);
    const mask = await maskOf(props, size, job.clips);
    current = laid(current, own, props, Boolean(spec.overlay), mask, size);
  }
  return current;
}

/** The board a step is on at `depth` (0: its own `board`, then `nested`'s), or none. */
const boardAt = (job: StepJob, depth: number) =>
  depth === 0 ? job.board : job.nested?.[depth - 1]?.board;

/** A board's steps (its own first) drawn and laid on `base`. */
async function boardOn(
  base: Floats,
  jobs: StepJob[],
  size: Size,
  depth: number,
): Promise<Floats> {
  const [first, ...rest] = jobs;
  const own = first.layers.find((layer) => layer.kind === 'board');
  if (!own) throw new Error('A board without its own layer.');
  if (!first.enabled) return base;
  const from =
    depth === 0 ? first.boardFrom : first.nested?.[depth - 1]?.boardFrom;
  const start = from === 'below' ? base : clear(size);
  let drawn = await exactSteps(start, rest, size, depth + 1);
  const props = propsOf('board', own.props);
  let mask = await maskOf(props, size, first.clips);
  const style = layerStyle(props);
  if (style && mask) {
    // The mask shapes what is on the layer, and the style follows it.
    drawn = exactFaded(clear(size), drawn, mask, 100);
    mask = null;
  }
  if (style) {
    const on = (data: Floats) => ({ data, ...size });
    drawn = exactStyled(
      on(drawn),
      style,
      String(props.blend) === 'source-over' ? on(base) : null,
    ).data;
  }
  const blendIf = blendIfOf(props);
  if (blendIf) mask = exactBlendIf(mask, drawn, base, blendIf);
  return laid(base, drawn, props, true, mask, size);
}

/** `jobs` on `start`, boards (at `depth`) drawn apart and laid on as one. */
export async function exactSteps(
  start: Floats,
  jobs: StepJob[],
  size: Size,
  depth = 0,
): Promise<Floats> {
  let current = start;
  for (let i = 0; i < jobs.length; ) {
    const board = boardAt(jobs[i], depth);
    if (!board) {
      if (jobs[i].enabled) current = await stepOn(current, jobs[i], size);
      i++;
      continue;
    }
    let end = i + 1;
    while (end < jobs.length && boardAt(jobs[end], depth) === board) end++;
    current = await boardOn(current, jobs.slice(i, end), size, depth);
    i = end;
  }
  return current;
}
