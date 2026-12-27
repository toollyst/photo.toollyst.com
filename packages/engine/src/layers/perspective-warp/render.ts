import {
  perspectiveWarpMap,
  planesSteps,
  warpPlanes,
} from '../../filters/perspective-warp';
import { remapPixels } from '../../filters/wide-angle';
import { bent } from '../../render/bent';
import { taken } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { perspectiveWarp } from './spec';

/** The picture under the layer, each plane's part where its corners went. */
export const renderPerspectiveWarp: LayerRenderer<
  typeof perspectiveWarp.props
> = async (input, props, { check }) => {
  const { width, height } = input;
  const planes = warpPlanes(props.planes, props.warped, width, height);
  if (props.sharp) {
    const field = await taken(planesSteps(planes, width, height), () => {
      check();
      return true;
    });
    return field
      ? bent(input, field, { sharp: true, clear: true }, check)
      : input;
  }
  const map = perspectiveWarpMap(planes, width, height);
  if (!map) return input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const out = new ImageData(width, height);
  remapPixels({ data: image.data, width, height }, map, out.data);
  context.putImageData(out, 0, 0);
  return canvas;
};
