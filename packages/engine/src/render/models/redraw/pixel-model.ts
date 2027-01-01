import {
  type LevelTileSink,
  runTiles,
  type TileSink,
} from '../../../core/pixels/tiles';
import type { RenderContext } from '../../../layers/define';
import type { Pixels } from '../../../retouch/pixels';
import { onnxSession } from '../onnx';
import { keepBroadColor } from './broad-color';

/*
 * Worker only. A model that draws a picture again at its own size, pixel
 * for pixel: without its noise, without its shake. It runs in tiles of a
 * fixed size, so memory stays the same for any photo and WebGPU compiles
 * its shaders once; they overlap and blend, so no seam shows (`runTiles`).
 * The broad color of the picture is kept (`broad-color.ts`): such a model
 * moves whole areas a little.
 */

export type PixelModel = {
  /** The kind of answer it gives: what its keys begin with (`answering.ts`), and its item in the catalog. */
  item: string;
  /**
   * Each tile it sees, as its own steps allow. Larger tiles run faster a
   * pixel and less of each is shared.
   */
  tile: number;
  /** What neighbouring tiles share, blended across. */
  overlap: number;
  /** What the layer says while it loads, while its tiles are drawn, and when the device can't have it. */
  loading: string;
  doing: string;
  missing: string;
};

/**
 * What a run of a model tells and asks as it goes: what it is doing, the
 * tiles done of all of them, and whether it is still wanted. Such a layer
 * is a long one (the user, 2026-10-26): about a million multiply-adds a
 * pixel, seconds to minutes at full size, so it says how far it is and
 * stops between tiles once it is replaced.
 */
export type ModelRun = Pick<RenderContext, 'status'> &
  Partial<Pick<RenderContext, 'progress' | 'check'>>;

const lasts = new Map<PixelModel, unknown>();

/**
 * The model ready to run: it takes a tile (RGB planes, 0–1) and gives it
 * drawn again, its broad color kept. `opened`: it was opened for this, and
 * its first tile takes longer.
 */
export async function openModel(
  model: PixelModel,
  status: RenderContext['status'],
): Promise<{
  draw: (planes: Float32Array) => Promise<Float32Array>;
  opened: boolean;
}> {
  const { item, tile, loading, doing, missing } = model;
  const { ort, session } = await onnxSession(item, status, loading).catch(
    () => {
      throw new Error(missing);
    },
  );
  const opened = lasts.get(model) !== session;
  lasts.set(model, session);
  status(doing);
  const [input] = session.inputNames;
  const [output] = session.outputNames;
  return {
    opened,
    async draw(planes) {
      const outputs = await session.run(
        { [input]: new ort.Tensor('float32', planes, [1, 3, tile, tile]) },
        { patient: true },
      );
      const drawn = outputs[output].data;
      keepBroadColor(planes, drawn, tile, tile);
      return drawn;
    },
  };
}

/**
 * The picture drawn again, into `sink` (its size, empty): bytes
 * (`TileSink`), or each tile as the model drew it (`LevelTileSink`, the
 * GPU engine's), colors only.
 */
export async function drawInto(
  model: PixelModel,
  picture: Pixels,
  sink: TileSink | LevelTileSink,
  { status, progress, check }: ModelRun,
): Promise<void> {
  check?.();
  const { draw } = await openModel(model, status);
  const { tile, overlap } = model;
  await runTiles(
    picture,
    { tile, overlap, scale: 1, factor: 1, fixed: true },
    draw,
    sink,
    { progress, check },
  );
}
