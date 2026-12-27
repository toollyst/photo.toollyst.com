import { type PuppetMode, pinsOf, puppetField } from '../../filters/puppet';
import { bent } from '../../render/bent';
import type { LayerRenderer } from '../define';
import type { puppet } from './spec';

/** The picture under the layer, bent by the pins. */
export const renderPuppet: LayerRenderer<typeof puppet.props> = (
  input,
  { pins, mode, reach, sharp },
  { check },
) => {
  // Low reach weighs near pins most: the weight's power is its inverse.
  const field = puppetField(
    pinsOf(pins),
    input.width,
    input.height,
    String(mode) as PuppetMode,
    { reach: 1 / reach, sharp },
  );
  return field ? bent(input, field, { sharp }, check) : input;
};
