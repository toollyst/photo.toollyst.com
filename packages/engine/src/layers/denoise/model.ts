import {
  type LevelTileSink,
  runTiles,
  type TileSink,
} from '../../core/pixels/tiles';
import { onnxSession } from '../../render/models/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';
import { keepBroadColor } from './color';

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
export const TILE = 512;
/** What neighbouring tiles share, blended across. */
export const OVERLAP = 32;

/**
 * What a run of the model tells and asks as it goes: what it is doing,
 * the tiles done of all of them, and whether it is still wanted. It is a
 * long layer (the user, 2026-10-26): about 1.1M multiply-adds a pixel,
 * seconds to minutes at full size, so it says how far it is and stops
 * between tiles once it is replaced.
 */
export type DenoiseRun = Pick<RenderContext, 'status'> &
  Partial<Pick<RenderContext, 'progress' | 'check'>>;

/** What it says while its tiles are drawn. */
export const REDUCING = 'Reducing noise…';

/** What the layer says when the device can't have the model. */
export const MISSING_MODEL =
  'Couldn’t load the noise reduction model. Check your connection and try again.';

let last: unknown = null;

/**
 * The model ready to run: it takes a tile (RGB planes, 0–1) and gives it
 * without its noise, the broad color of the picture kept (`color.ts`).
 * `opened`: it was opened for this, and its first tile takes longer.
 */
export async function openDenoiser(status: RenderContext['status']): Promise<{
  clean: (planes: Float32Array) => Promise<Float32Array>;
  opened: boolean;
}> {
  const { ort, session } = await onnxSession(
    'denoise',
    status,
    'Loading the noise reduction model…',
  ).catch(() => {
    throw new Error(MISSING_MODEL);
  });
  const opened = last !== session;
  last = session;
  status(REDUCING);
  const [input] = session.inputNames;
  const [output] = session.outputNames;
  return {
    opened,
    async clean(planes) {
      const outputs = await session.run(
        { [input]: new ort.Tensor('float32', planes, [1, 3, TILE, TILE]) },
        { patient: true },
      );
      const drawn = outputs[output].data;
      keepBroadColor(planes, drawn, TILE, TILE);
      return drawn;
    },
  };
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
  const { clean } = await openDenoiser(status);
  await runTiles(
    picture,
    { tile: TILE, overlap: OVERLAP, scale: 1, factor: 1, fixed: true },
    clean,
    sink,
    { progress, check },
  );
}
