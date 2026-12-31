import { calibratePixels } from '../../core/color/calibration';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { calibration } from './spec';

export const renderCalibration: LayerRenderer<typeof calibration.props> = (
  input,
  props,
) => withPixels(input, (data) => calibratePixels(data, props));
