import { withPixels } from '../../render/canvas';
import { fixRedEye } from '../../retouch/red-eye';
import type { LayerRenderer } from '../define';
import type { redEye } from './spec';

export const renderRedEye: LayerRenderer<typeof redEye.props> = (
  input,
  { area, pupil, darken, type, catchlight },
) =>
  withPixels(input, (data, width, height) => {
    fixRedEye(
      data,
      width,
      height,
      {
        x: area.x * width,
        y: area.y * height,
        width: area.width * width,
        height: area.height * height,
      },
      { pupil, darken, kind: type, catchlight },
    );
  });
