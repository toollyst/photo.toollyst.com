import {
  type LevelTileSink,
  pixelSink,
  runTiles,
  type TileSink,
} from '../../core/pixels/tiles';
import { onnxSession } from '../../render/models/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';

/*
 * Worker only. Takes the noise out of a picture with the denoise item's
 * model (SCUNet, see the catalog), pixel for pixel: noise is per pixel, so
 * the model sees the pixels it is given, never a copy scaled to its liking.
 * It runs in tiles of a fixed size, so memory stays the same for any
 * photo and WebGPU compiles its shaders once; they overlap and blend, so no
 * seam shows (`runTiles`).
 */

/**
 * Each tile the model sees: a multiple of 64, the model’s own step. Larger
 * tiles run faster a pixel and less of each is shared: on WebGPU 512
 * takes about a quarter less time than 256 for the whole picture.
 */
const TILE = 512;
/** What neighbouring tiles share, blended across. */
const OVERLAP = 32;

/**
 * What a run of the model tells and asks as it goes: what it is doing,
 * the tiles done of all of them, and whether it is still wanted. It is a
 * long layer (the user, 2026-10-26): about 1.1M multiply-adds a pixel,
 * seconds to minutes at full size, so it says how far it is and stops
 * between tiles once it is replaced.
 */
export type DenoiseRun = Pick<RenderContext, 'status'> &
  Partial<Pick<RenderContext, 'progress' | 'check'>>;

/** The picture with its noise taken out; alpha as it was. */
export async function denoisePixels(
  picture: Pixels,
  run: DenoiseRun,
): Promise<Pixels> {
  const sink = pixelSink(picture.width, picture.height);
  await denoiseInto(picture, sink, run);
  return sink.pixels;
}

/**
 * The picture with its noise taken out, into `sink` (its size, empty):
 * bytes (`TileSink`), or each tile as the model drew it (`LevelTileSink`,
 * the GPU engine's), colors only.
 */
export async function denoiseInto(
  picture: Pixels,
  sink: TileSink | LevelTileSink,
  { status, progress, check }: DenoiseRun,
): Promise<void> {
  check?.();
  const { ort, session } = await onnxSession(
    'denoise',
    status,
    'Loading the noise reduction model…',
  ).catch(() => {
    throw new Error(
      'Couldn’t load the noise reduction model. Check your connection and try again.',
    );
  });
  status('Reducing noise…');
  const [input] = session.inputNames;
  const [output] = session.outputNames;
  await runTiles(
    picture,
    { tile: TILE, overlap: OVERLAP, scale: 1, factor: 1, fixed: true },
    async (tile) => {
      const outputs = await session.run({
        [input]: new ort.Tensor('float32', tile, [1, 3, TILE, TILE]),
      });
      return outputs[output].data;
    },
    sink,
    { progress, check },
  );
}
