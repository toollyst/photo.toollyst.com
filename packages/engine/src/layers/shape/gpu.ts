import type { Size } from '../../core/types';
import type { Drawing } from '../../render/drawing';
import { assetBitmaps } from '../../render/gpu/asset-pictures';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import { drawnFromValues } from '../../render/gpu/paint/kept-drawings';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { type ArtSources, brushArtOf } from '../brushes';
import { drawMarks, placeTransform } from '../paint-ops';
import { sayIfFreeformSlow } from '../radial-fill';
import { shape } from './spec';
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
  { art, picture }: ArtSources,
): Promise<Drawing> {
  const found = await brushArtOf(props, art ?? (async () => null), picture);
  const { marks } = shapeVector.draw(props, image, undefined, found);
  const place = placeTransform(props.placement, image);
  return (sink, cover) => drawMarks(sink, cover, marks, place);
}

const drawShape: GpuRenderer<typeof shape.props> = async (
  input,
  props,
  context,
) => {
  sayIfFreeformSlow(props, context.status, input.width * input.height);
  // A pattern fill's picture as the canvas draws it, in 8 bits.
  const pictures = assetBitmaps(context.device, context.asset);
  try {
    return drawnPicture(
      context.device,
      input.width,
      input.height,
      await shapeDrawing(input, props, {
        art: context.art,
        picture: pictures.picture,
      }),
    );
  } finally {
    pictures.close();
  }
};

/** Kept while its values stay (`drawnFromValues`): it draws from them alone. */
export const gpuShape = drawnFromValues(shape, drawShape);
