import {
  boxBlurPlanes,
  lensBlur,
  motionBlur,
  spinBlur,
  surfaceBlur,
  zoomBlur,
} from '../../filters/blurs';
import { fromPlanes, type Planes, toPlanes } from '../../filters/planes';
import { blurCanvas } from '../../render/blur';
import { withPixels } from '../../render/canvas';
import { withinRegion } from '../../render/region';
import type { LayerRenderer } from '../define';
import type { blur } from './spec';

type Props = Parameters<LayerRenderer<typeof blur.props>>[1];

/** Every blur but the Gaussian, on floats; sizes from shares of the short side. */
function blurPlanes(planes: Planes, props: Props): Planes {
  const short = Math.min(planes.width, planes.height);
  const radius = (short * props.radius) / 100;
  const cx = (planes.width * props.centerX) / 100;
  const cy = (planes.height * props.centerY) / 100;
  switch (props.method) {
    case 'box':
      return boxBlurPlanes(planes, radius);
    case 'motion':
      return motionBlur(planes, props.angle, (short * props.distance) / 100);
    case 'spin':
      return spinBlur(planes, cx, cy, props.spin);
    case 'zoom':
      return zoomBlur(planes, cx, cy, 1 + props.zoom / 100);
    case 'surface':
      return surfaceBlur(planes, radius, props.edges);
    case 'lens':
      return lensBlur(
        planes,
        radius * 2,
        props.highlights,
        props.highlightLevel,
      );
    default:
      return planes;
  }
}

export const renderBlur: LayerRenderer<typeof blur.props> = (input, props) => {
  if (!props.method || props.method === 'gaussian') {
    const radius = (Math.min(input.width, input.height) * props.radius) / 100;
    return withinRegion(input, blurCanvas(input, radius), props);
  }
  // A lens mixes light as light does; the others mix the picture's values.
  const linear = props.method === 'lens';
  const blurred = withPixels(input, (data, width, height) =>
    fromPlanes(
      blurPlanes(toPlanes(data, width, height, linear), props),
      data,
      linear,
    ),
  );
  return withinRegion(input, blurred, props);
};
