import { type MixRow, channelMixer as mixPixels } from '../../adjust/channels';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type channelMixer, type MIX_OUTPUTS, MIX_SOURCES } from './spec';

type Props = Parameters<LayerRenderer<typeof channelMixer.props>>[1];

const rowOf = (props: Props, output: (typeof MIX_OUTPUTS)[number]['id']) =>
  Object.fromEntries(
    MIX_SOURCES.map((source) => [source.key, props[`${output}${source.id}`]]),
  ) as MixRow;

export const renderChannelMixer: LayerRenderer<typeof channelMixer.props> = (
  input,
  props,
) =>
  withPixels(input, (data) =>
    mixPixels(data, {
      red: rowOf(props, 'red'),
      green: rowOf(props, 'green'),
      blue: rowOf(props, 'blue'),
      monochrome: props.monochrome,
      linear: props.linear,
    }),
  );
