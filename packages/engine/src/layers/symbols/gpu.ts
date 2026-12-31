import type { Size } from '../../core/types';
import type { Drawing } from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { type ArtSources, brushArtOf } from '../brushes';
import { drawMarks, placeTransform } from '../paint-ops';
import type { symbols } from './spec';
import { symbolsVector } from './vector';

/*
 * Worker only. A symbol set on the GPU (`render.ts`): the copies its
 * vectors draw in the set's box, the symbol's outlines each rasterised as
 * the canvas draws them and painted in floats, or its picture laid on as
 * it is (`paint-ops.ts`). An overlay.
 */
export const gpuSymbols: GpuRenderer<typeof symbols.props> = async (
  input,
  props,
  { device, art },
) =>
  drawnPicture(
    device,
    input.width,
    input.height,
    await symbolsDrawing(input, props, { art }),
  );

/** What a symbol set draws on a picture `input` big, the symbol from `art`, said to a sink. */
export async function symbolsDrawing(
  input: Size,
  props: PropsOf<typeof symbols.props>,
  { art }: Pick<ArtSources, 'art'>,
): Promise<Drawing> {
  if (!props.brushArt) throw new Error('This symbol set copies no layer.');
  const found = await brushArtOf(props, art ?? (async () => null));
  const { marks } = symbolsVector.draw(props, input, undefined, found);
  const place = placeTransform(props.placement, input);
  return (sink, cover) => drawMarks(sink, cover, marks, place);
}
