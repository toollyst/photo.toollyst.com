import type { Intent } from '../../color/icc';
import type { RgbSpaceId } from '../../color/profiles';
import { convertRgbPixels } from '../../color/separation';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { convertProfile } from './spec';

export const renderConvertProfile: LayerRenderer<
  typeof convertProfile.props
> = (input, props) =>
  props.space === 'srgb'
    ? input
    : withPixels(input, (data) =>
        convertRgbPixels(data, props.space as RgbSpaceId, {
          intent: props.intent as Intent,
          blackPoint: props.blackPoint,
        }),
      );
