import { shearCurve, shearPixels } from '../../filters/displace';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { shear } from './spec';

export const renderShear: LayerRenderer<typeof shear.props> = (input, props) =>
  withPixels(input, (data, width, height) => {
    data.set(
      shearPixels(
        { data: Uint8ClampedArray.from(data), width, height },
        shearCurve(props.top, props.middle, props.bottom, width),
        props.edges === 'repeat' ? 'repeat' : 'wrap',
      ),
    );
  });
