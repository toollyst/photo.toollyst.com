import type { OutputSettings } from '../../core/types';
import type { PropsOf } from '../../schema';
import type { encode } from './spec';

/** How the result is encoded, as the output layer's settings say (both engines). */
export function outputOf(props: PropsOf<typeof encode.props>): OutputSettings {
  const bySize =
    props.format !== 'image/png' &&
    props.format !== 'image/gif' &&
    props.mode === 'size';
  return {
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
    hdr: props.hdr,
  };
}
