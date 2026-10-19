import { hdrToning as tonePixels, tonesHdr } from '../../adjust/hdr-toning';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { hdrToning } from './spec';

export const renderHdrToning: LayerRenderer<typeof hdrToning.props> = (
  input,
  props,
) =>
  tonesHdr(props)
    ? withPixels(input, (data, width, height) =>
        tonePixels(data, width, height, props),
      )
    : input;
