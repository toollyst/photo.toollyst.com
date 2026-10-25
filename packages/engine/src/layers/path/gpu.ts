import type { Size } from '../../core/types';
import type { Drawing } from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/drawing';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { brushArtOf } from '../brushes';
import { drawMarks, placeTransform } from '../paint-ops';
import { sayIfFreeformSlow } from '../radial-fill';
import type { path } from './spec';
import { pathVector } from './vector';

/*
 * Worker only. A path on the GPU (`render.ts`): the marks its vectors
 * draw (`pathVector`), in its box, filled and outlined, each coverage
 * rasterised as the canvas draws it and its paint laid on in floats
 * (`paint-ops.ts`). An overlay: the engine lays it over the picture.
 */
export async function pathDrawing(
  image: Size,
  props: PropsOf<typeof path.props>,
  { art, asset }: Pick<GpuContext, 'art' | 'asset'>,
): Promise<Drawing> {
  const found = await brushArtOf(props, art ?? (async () => null), asset);
  const { marks } = pathVector.draw(props, image, undefined, found);
  const place = placeTransform(props.placement, image);
  return (sink, cover) => drawMarks(sink, cover, marks, place);
}

export const gpuPath: GpuRenderer<typeof path.props> = async (
  input,
  props,
  context,
) => {
  sayIfFreeformSlow(props, context.status, input.width * input.height);
  return drawnPicture(
    context.device,
    input.width,
    input.height,
    await pathDrawing(input, props, context),
  );
};
