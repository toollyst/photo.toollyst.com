import {
  type LevelTileSink,
  runTiles,
  type TilePlan,
  type TileSink,
} from '../../core/pixels/tiles';
import { REAL_ESRGAN_PLUS, REALESR_GENERAL } from '../../models/catalog';
import { fitScale } from '../../render/canvas';
import { modelOf, onnxSession } from '../../render/models/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';

/*
 * Worker only. Upscales with the upscale item's model (see the catalog):
 * Real-ESRGAN x2plus or x4plus on WebGPU, else realesr-general-x4v3 on any
 * device, in tiles that overlap and fade into each other. Both engines run
 * it; the 8-bit one rounds what it draws to bytes, the GPU one keeps it.
 */

/** Overlap of neighbouring tiles, in pixels of the photo. */
const OVERLAP = 16;

export const MISSING_MODEL =
  'Couldn’t load the upscaler. Check your connection and try again.';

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
  return (done: number, total: number) => {
    const quarter = Math.min(3, Math.floor((done / Math.max(1, total)) * 4));
    if (quarter === said) return;
    said = quarter;
    if (quarter === 0) status('Upscaling…');
    else if (quarter === 1) status('Upscaling… a quarter done');
    else if (quarter === 2) status('Upscaling… half done');
    else status('Upscaling… almost done');
  };
}

/**
 * The full-size result's size, which must fit what this device can edit
 * (the preview's too): or the step fails before the model runs.
 */
export function upscaledSize(
  input: { width: number; height: number },
  factor: 2 | 4,
  scale: number,
) {
  const width = Math.round(input.width / scale) * factor;
  const height = Math.round(input.height / scale) * factor;
  if (fitScale(width, height) < 1) {
    throw new Error(
      factor === 4
        ? `Upscaling 4× would make the image ${width}×${height}, larger than this device can edit. Try 2×, or crop the photo first.`
        : `Upscaling 2× would make the image ${width}×${height}, larger than this device can edit. Crop the photo first.`,
    );
  }
  return { width, height };
}

/** The model this device upscales with, loaded, and how it runs at `factor`. */
export async function upscaler(factor: 2 | 4, status: RenderContext['status']) {
  const failed = () => {
    throw new Error(MISSING_MODEL);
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
  /** `picture` drawn `factor` times larger into `sink`. */
  const draw = (picture: Pixels, sink: TileSink | LevelTileSink) =>
    runTiles(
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
      sink,
      { progress: progressOf(status) },
    );
  return { model, draw };
}

/** A key for a picture's pixels (FNV-1a over every byte, and its size). */
export function pixelsKey({ width, height, data }: Pixels): string {
  let hash = 0x811c9dc5;
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  for (let i = 0; i < words.length; i++) {
    hash = Math.imul(hash ^ words[i], 0x01000193);
  }
  return `${width}x${height}:${hash >>> 0}`;
}
