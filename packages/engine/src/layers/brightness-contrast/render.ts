import {
  brightenPixels,
  isNeutralBrightness,
} from '../../adjust/brightness-contrast';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { brightnessContrast } from './spec';

export const renderBrightnessContrast: LayerRenderer<
  typeof brightnessContrast.props
> = (input, props) =>
  isNeutralBrightness(props)
    ? input
    : withPixels(input, (data) => brightenPixels(data, props));
