import { rgbOfHex } from '../../core/color/color-space';
import { type LightKind, lighting as light } from '../../filters/render';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { lighting } from './spec';

export const renderLighting: LayerRenderer<typeof lighting.props> = (
  input,
  props,
) =>
  withPixels(input, (data, width, height) =>
    light(data, width, height, {
      kind: props.light as LightKind,
      x: props.x / 100,
      y: props.y / 100,
      toX: props.toX / 100,
      toY: props.toY / 100,
      spread: props.spread,
      intensity: props.intensity,
      ambience: props.ambience,
      color: rgbOfHex(props.color),
      height: props.height,
    }),
  );
