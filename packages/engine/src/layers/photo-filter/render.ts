import {
  photoFilter as filterPixels,
  PHOTO_FILTERS,
} from '../../adjust/channels';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { photoFilter } from './spec';

export const renderPhotoFilter: LayerRenderer<typeof photoFilter.props> = (
  input,
  props,
) => {
  if (!props.density) return input;
  const color =
    PHOTO_FILTERS[props.filter as keyof typeof PHOTO_FILTERS] ?? props.color;
  return withPixels(input, (data) =>
    filterPixels(data, color, props.density, props.preserveLuminosity),
  );
};
