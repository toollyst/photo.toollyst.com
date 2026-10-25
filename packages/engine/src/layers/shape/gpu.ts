import type { Size } from '../../core/types';
import type { Drawing } from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/drawing';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { brushArtOf } from '../brushes';
import { drawMarks, placeTransform } from '../paint-ops';
import { sayIfFreeformSlow } from '../radial-fill';
import type { shape } from './spec';
import { shapeVector } from './vector';

/*
 * Worker only. A shape on the GPU (`render.ts`): the marks its vectors
 * draw (`shapeVector`), in its box, each fill and outline's coverage
 * rasterised as the canvas draws it and its paint laid on in floats
 * (`paint-ops.ts`). An overlay: the engine lays it over the picture.
 */
export async function shapeDrawing(
  image: Size,
  props: PropsOf<typeof shape.props>,
  { art, asset }: Pick<GpuContext, 'art' | 'asset'>,
): Promise<Drawing> {
  const found = await brushArtOf(props, art ?? (async () => null), asset);
  const { marks } = shapeVector.draw(props, image, undefined, found);
  const place = placeTransform(props.placement, image);
  return (sink, cover) => drawMarks(sink, cover, marks, place);
}

export const gpuShape: GpuRenderer<typeof shape.props> = async (
  input,
  props,
  context,
) => {
  sayIfFreeformSlow(props, context.status, input.width * input.height);
  return drawnPicture(
    context.device,
    input.width,
    input.height,
    await shapeDrawing(input, props, context),
  );
};
