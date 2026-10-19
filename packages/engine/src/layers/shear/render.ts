import { shearPixels } from '../../filters/displace';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { shear } from './spec';

export const renderShear: LayerRenderer<typeof shear.props> = (input, props) =>
  withPixels(input, (data, width, height) => {
    const [a, b, c] = [props.top, props.middle, props.bottom].map(
      (share) => (share / 100) * width,
    );
    // The parabola through the three: a at the top, b halfway, c at the bottom.
    const across = (t: number) =>
      a * (2 * t - 1) * (t - 1) + b * 4 * t * (1 - t) + c * t * (2 * t - 1);
    data.set(
      shearPixels(
        { data: Uint8ClampedArray.from(data), width, height },
        across,
        props.edges === 'repeat' ? 'repeat' : 'wrap',
      ),
    );
  });
