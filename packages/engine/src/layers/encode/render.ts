import type { LayerRenderer } from '../define';
import type { encode } from './spec';

export const renderEncode: LayerRenderer<typeof encode.props> = (
  input,
  props,
  context,
) => {
  const bySize =
    props.format !== 'image/png' &&
    props.format !== 'image/gif' &&
    props.mode === 'size';
  context.output = {
    format: props.format,
    quality: props.quality,
    targetKB: bySize ? props.targetKB : 0,
    shrink: props.shrink,
    matte: props.matte,
    png8: props.png8,
    colors: props.colors,
    dither: props.dither,
    depth: props.depth,
    profile: props.profile,
  };
  return input;
};
