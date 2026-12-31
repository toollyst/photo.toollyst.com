import { assetBitmaps } from '../../render/gpu/asset-pictures';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { drawMarks, placeTransform } from '../paint-ops';
import { faceArtOf } from './fills';
import type { livePaint } from './spec';
import { livePaintVector } from './vector';

/*
 * Worker only. Live Paint on the GPU (`render.ts`): the faces and edges
 * its vectors draw, in its box, each coverage rasterised as the canvas
 * draws it and its paint laid on in floats (`paint-ops.ts`). An overlay.
 */
export const gpuLivePaint: GpuRenderer<typeof livePaint.props> = async (
  input,
  props,
  { device, art, asset },
) => {
  // A pattern's picture as the canvas draws it, in 8 bits.
  const pictures = assetBitmaps(device, asset);
  try {
    const found = await faceArtOf(
      props,
      art ?? (async () => null),
      pictures.picture,
    );
    const { marks } = livePaintVector.draw(props, input, undefined, found);
    const place = placeTransform(props.placement, input);
    return await drawnPicture(
      device,
      input.width,
      input.height,
      (sink, cover) => drawMarks(sink, cover, marks, place),
    );
  } finally {
    pictures.close();
  }
};
