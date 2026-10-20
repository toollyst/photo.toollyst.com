import { perspectiveWarpMap, warpPlanes } from '../../filters/perspective-warp';
import { remapPixels } from '../../filters/wide-angle';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { perspectiveWarp } from './spec';

/** The picture under the layer, each plane's part where its corners went. */
export const renderPerspectiveWarp: LayerRenderer<
  typeof perspectiveWarp.props
> = (input, props) => {
  const { width, height } = input;
  const map = perspectiveWarpMap(
    warpPlanes(props.planes, props.warped, width, height),
    width,
    height,
  );
  if (!map) return input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const out = new ImageData(width, height);
  remapPixels({ data: image.data, width, height }, map, out.data);
  context.putImageData(out, 0, 0);
  return canvas;
};
