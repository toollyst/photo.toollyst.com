import { runTiles, type TilePlan } from '../../core/tiles';
import { REAL_ESRGAN_PLUS, REALESR_GENERAL } from '../../models/catalog';
import { createCanvas, fitScale } from '../../render/canvas';
import { modelOf, onnxSession } from '../../render/onnx';
import type { LayerRenderer, RenderContext } from '../define';
import { type upscale, upscaleFactor } from './spec';

/*
 * Worker only. Upscales with the upscale item's model (see the catalog):
 * Real-ESRGAN x2plus or x4plus on WebGPU, else realesr-general-x4v3 on any
 * device, in tiles that overlap and fade into each other.
 *
 * A quick preview (a large photo, computed on a smaller copy first) is the
 * copy scaled smoothly: the same size and place as the result, without the
 * model, which runs once, on the full-size photo, when the edits settle.
 */

/** Overlap of neighbouring tiles, in pixels of the photo. */
const OVERLAP = 16;

/** How each model runs at each factor: which of its files, and its tiles. */
const RUNS: Record<
  string,
  Record<2 | 4, Omit<TilePlan, 'factor'> & { file: number }>
> = {
  [REAL_ESRGAN_PLUS.id]: {
    2: { file: 0, scale: 2, tile: 256, overlap: OVERLAP },
    4: { file: 1, scale: 4, tile: 128, overlap: OVERLAP },
  },
  [REALESR_GENERAL.id]: {
    // ×2 is the ×4 halved, as Real-ESRGAN does with this model.
    2: { file: 0, scale: 4, tile: 256, overlap: OVERLAP },
    4: { file: 0, scale: 4, tile: 256, overlap: OVERLAP },
  },
};

/** Says how far along it is, a quarter at a time (the worker has no translator for numbers). */
function progressOf(status: RenderContext['status']) {
  let said = -1;
  return (done: number) => {
    const quarter = Math.min(3, Math.floor(done * 4));
    if (quarter === said) return;
    said = quarter;
    if (quarter === 0) status('Upscaling…');
    else if (quarter === 1) status('Upscaling… a quarter done');
    else if (quarter === 2) status('Upscaling… half done');
    else status('Upscaling… almost done');
  };
}

/** A key for a picture's pixels (FNV-1a over every byte, and its size). */
function keyOf({ width, height, data }: ImageData): string {
  let hash = 0x811c9dc5;
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  for (let i = 0; i < words.length; i++) {
    hash = Math.imul(hash ^ words[i], 0x01000193);
  }
  return `${width}x${height}:${hash >>> 0}`;
}

/**
 * The last result, kept, or the one being drawn: a look at the photo (an
 * agent's render or check) renders it again apart from the photo, and the
 * model takes seconds to minutes. A look asked while it draws waits for
 * it. Only the last one, so it holds one picture.
 */
let last: { key: string; picture: Promise<ImageBitmap> } | null = null;

async function upscaleWithModel(
  input: ImageBitmap,
  factor: 2 | 4,
  status: RenderContext['status'],
): Promise<OffscreenCanvas> {
  const failed = () => {
    throw new Error(
      'Couldn’t load the upscaler. Check your connection and try again.',
    );
  };
  status('Loading the upscaler…');
  const model = await modelOf('upscale').catch(failed);
  const run = RUNS[model]?.[factor];
  if (!run) throw new Error('This upscaler is not supported.');
  const { ort, session } = await onnxSession(
    'upscale',
    status,
    'Loading the upscaler…',
    run.file,
  ).catch(failed);

  const { width, height } = input;
  const [source, sourceContext] = createCanvas(width, height);
  sourceContext.drawImage(input, 0, 0);
  const picture = sourceContext.getImageData(0, 0, width, height);
  source.width = 0;
  const key = `${model}:${factor}:${keyOf(picture)}`;
  let drawing = last?.key === key ? last.picture : null;
  if (!drawing) {
    const [drawn, drawnContext] = createCanvas(width * factor, height * factor);
    drawing = runTiles(
      picture,
      { ...run, factor },
      async (planes, w, h) => {
        const outputs = await session.run({
          [session.inputNames[0]]: new ort.Tensor('float32', planes, [
            1,
            3,
            h,
            w,
          ]),
        });
        const result = outputs[session.outputNames[0]];
        if (
          result.dims[2] !== h * run.scale ||
          result.dims[3] !== w * run.scale
        ) {
          throw new Error('This upscaler is not supported.');
        }
        return result.data;
      },
      {
        read: (box) =>
          drawnContext.getImageData(box.x, box.y, box.width, box.height),
        write: (pixels, x, y) =>
          drawnContext.putImageData(
            new ImageData(
              pixels.data as Uint8ClampedArray<ArrayBuffer>,
              pixels.width,
              pixels.height,
            ),
            x,
            y,
          ),
      },
      progressOf(status),
    ).then(() => createImageBitmap(drawn));
    const before = last;
    const mine = { key, picture: drawing };
    last = mine;
    drawing.then(
      () =>
        void before?.picture.then(
          (old) => old.close(),
          () => undefined,
        ),
      () => {
        // A failed drawing isn't kept: the next look tries again.
        if (last === mine) last = before;
      },
    );
  }
  const result = await drawing;
  const [out, outContext] = createCanvas(result.width, result.height);
  outContext.drawImage(result, 0, 0);
  return out;
}

export const renderUpscale: LayerRenderer<typeof upscale.props> = (
  input,
  props,
  { scale, status },
) => {
  const factor = upscaleFactor(props);
  // The full-size result must fit in a canvas here, the preview's too.
  const width = Math.round(input.width / scale) * factor;
  const height = Math.round(input.height / scale) * factor;
  if (fitScale(width, height) < 1) {
    throw new Error(
      factor === 4
        ? `Upscaling 4× would make the image ${width}×${height}, larger than this device can edit. Try 2×, or crop the photo first.`
        : `Upscaling 2× would make the image ${width}×${height}, larger than this device can edit. Crop the photo first.`,
    );
  }
  if (scale < 1) {
    const [canvas, context] = createCanvas(
      input.width * factor,
      input.height * factor,
    );
    context.drawImage(input, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  return upscaleWithModel(input, factor, status);
};
