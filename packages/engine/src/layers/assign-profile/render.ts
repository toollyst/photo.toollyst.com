import type { RgbSpaceId } from '../../color/profiles';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { profileReading, readPixels } from './reading';
import type { assignProfile } from './spec';

export const renderAssignProfile: LayerRenderer<typeof assignProfile.props> = (
  input,
  props,
) =>
  props.space === props.was
    ? input
    : withPixels(input, (data) =>
        readPixels(
          data,
          profileReading(props.space as RgbSpaceId, props.was as RgbSpaceId),
        ),
      );
