import { boxBlur } from '../../core/pixels/box-blur';
import { deblurCorrection } from '../../filters/deblur';
import {
  edgeMask,
  edgeStrength,
  type SharpenSettings,
  sharpenOnCopy,
  sharpenPixels,
  sharpenReach,
} from '../../filters/detail';
import { SMALL_BLUR, smallBlur } from '../../filters/small-blur';
import { AT_ONCE, inBands } from '../../render/bands';
import { blurCanvas } from '../../render/blur';
import { keptBriefly } from '../../render/briefly';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { maskFromOriginal, rememberEdges } from './edges';
import type { sharpen } from './spec';

/** A blur wider than this is made on a smaller copy of the whole picture (`blurCanvas`). */
const WIDE_BLUR = 4;

export const renderSharpen: LayerRenderer<typeof sharpen.props> = (
  input,
  props,
  { scale, status, check, desk, part },
) => {
  if (props.amount === 0) return input;
  if (props.remove !== 'gaussian') {
    status('Removing the blur…');
    const [canvas, context] = createCanvas(input.width, input.height);
    context.drawImage(input, 0, 0);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const reach = props.radius * scale;
    sharpenPixels(
      image.data,
      undone(image.data, canvas.width, canvas.height, props, reach),
      canvas.width,
      canvas.height,
      { ...props, reach },
    );
    context.putImageData(image, 0, 0);
    return canvas;
  }
  const settings = { ...props, ...sharpenOnCopy(props, scale) };
  const { reach, masking } = settings;
  // The photo's smaller copy is masked by the photo's own edges.
  const memory = scale < 1 || part ? null : rememberEdges(desk, input, props);
  // What is on the screen is drawn again as a value is dragged, however
  // large: only at once is what was worked out of it still there.
  if (part || input.width * input.height <= AT_ONCE) {
    const mask =
      scale < 1 && masking > 0 && desk
        ? maskFromOriginal(desk, input, settings)
        : null;
    const held = part?.once ? null : part ? onScreen : ofCopy;
    return atOnce(input, settings, mask, memory, held);
  }
  const afar = reach > WIDE_BLUR ? softAfar(input, reach) : null;
  return inBands(
    input,
    sharpenReach(settings),
    (data, width, height, { y }, own) => {
      const soft = afar
        ? afar.getImageData(0, y, width, height).data
        : softOf(data, width, height, reach);
      let mask: Float32Array | null = null;
      if (masking > 0) {
        const strength = edgeStrength(data, width, height);
        mask = edgeMask(strength, width, height, masking, reach);
        memory?.add({ strength, mask }, y, own);
      }
      sharpenPixels(data, soft, width, height, settings, mask);
    },
    check,
  ).then((canvas) => {
    memory?.done();
    return canvas;
  });
};

type Settings = SharpenSettings & { reach: number };

/** The red, green and blue of `data` blurred as far as the sharpening reaches, 3 or 4 a pixel. */
function softOf(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  reach: number,
): Float32Array | Uint8ClampedArray {
  if (reach < SMALL_BLUR) return smallBlur(data, width, height, reach);
  const soft = data.slice();
  boxBlur(soft, width, height, reach);
  return soft;
}

/** The whole picture blurred far, on a smaller copy of it. */
const softAfar = (input: ImageBitmap, reach: number) =>
  blurCanvas(input, reach).getContext(
    '2d',
  ) as OffscreenCanvasRenderingContext2D;

/**
 * What the last picture done at once (a copy, or what is on the screen)
 * was read as, and what was worked out of it: a slider dragged changes one
 * of these at most, and only puts them together again.
 */
type Held = {
  input: ImageBitmap;
  bytes: Uint8ClampedArray;
  soft?: { reach: number; data: Float32Array | Uint8ClampedArray };
  strength?: Float32Array;
  mask?: { masking: number; reach: number; data: Float32Array };
};
const heldAs = (who: string) =>
  keptBriefly<Held>(who, (held) =>
    [held.bytes, held.soft?.data, held.strength, held.mask?.data].reduce(
      (sum, each) => sum + (each?.byteLength ?? 0),
      0,
    ),
  );
/** The copy drawn as a drag rests takes nothing from what the drag goes on with. */
const ofCopy = heldAs('sharpening');
const onScreen = heldAs('sharpening on the screen');

function atOnce(
  input: ImageBitmap,
  settings: Settings,
  /** Edges it is masked by instead of its own. */
  given: Float32Array | null,
  memory: ReturnType<typeof rememberEdges>,
  /** Where what is worked out of it is kept for the next. */
  held: typeof ofCopy | null,
): OffscreenCanvas {
  const { width, height } = input;
  const { reach, masking } = settings;
  const [canvas, context] = createCanvas(width, height);
  let known = held?.last() ?? null;
  if (known?.input !== input) {
    context.drawImage(input, 0, 0);
    known = { input, bytes: context.getImageData(0, 0, width, height).data };
  }
  const { bytes } = known;
  if (known.soft?.reach !== reach) {
    const data =
      reach > WIDE_BLUR
        ? softAfar(input, reach).getImageData(0, 0, width, height).data
        : softOf(bytes, width, height, reach);
    known.soft = { reach, data };
  }
  if (
    masking > 0 &&
    !given &&
    (known.mask?.masking !== masking || known.mask.reach !== reach)
  ) {
    known.strength ??= edgeStrength(bytes, width, height);
    const data = edgeMask(known.strength, width, height, masking, reach);
    known.mask = { masking, reach, data };
  }
  if (memory && known.strength && known.mask) {
    const { strength, mask } = known;
    memory.add({ strength, mask: mask.data }, 0, { from: 0, end: height });
    memory.done();
  }
  const image = new ImageData(
    bytes.slice() as Uint8ClampedArray<ArrayBuffer>,
    width,
    height,
  );
  sharpenPixels(
    image.data,
    known.soft.data,
    width,
    height,
    settings,
    given ?? known.mask?.data,
  );
  context.putImageData(image, 0, 0);
  held?.keep(known);
  return canvas;
}

/**
 * A stand-in for the blurred copy that makes the unsharp mask add what
 * deconvolving the brightness by a lens or motion blur adds: data − it.
 */
function undone(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  props: { remove: string; angle: number },
  reach: number,
): Float32Array {
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) {
    light[p] =
      0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
  }
  const correction = deblurCorrection(
    light,
    width,
    height,
    props.remove === 'motion'
      ? { kind: 'motion', length: reach * 2, angle: props.angle }
      : { kind: 'lens', radius: reach },
  );
  const out = new Float32Array(data.length);
  for (let p = 0; p < light.length; p++) {
    for (let c = 0; c < 3; c++) {
      out[p * 4 + c] = data[p * 4 + c] - correction[p];
    }
    out[p * 4 + 3] = data[p * 4 + 3];
  }
  return out;
}
