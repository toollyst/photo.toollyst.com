import { rgbOfHex } from '../../core/color/color-space';
import {
  type FlameKind,
  flameField,
  flamePixels,
} from '../../core/drawn/flame';
import { mapPath } from '../../core/path/vector-path';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { flame } from './spec';

/** An overlay: the fire, worked out as large as it need be and laid on. */
export const renderFlame: LayerRenderer<typeof flame.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  const short = Math.min(width, height) / 100;
  const field = flameField({
    kind: props.flame as FlameKind,
    path: mapPath(props.path, ({ x, y }) => ({ x: x * width, y: y * height })),
    width: props.width * short,
    length: props.length * short,
    tongues: props.tongues,
    direction: props.direction,
    turbulence: props.turbulence,
    detail: props.detail,
    glow: props.glow,
    seed: props.seed,
  });
  if (!field) return canvas;
  const pixels = flamePixels(
    field,
    {
      edge: rgbOfHex(props.edge),
      flame: rgbOfHex(props.color),
      hot: rgbOfHex(props.hot),
    },
    props.glow,
  );
  const [own, to] = createCanvas(field.width, field.height);
  to.putImageData(new ImageData(pixels, field.width, field.height), 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    own,
    field.x,
    field.y,
    field.width / field.scale,
    field.height / field.scale,
  );
  own.width = 0;
  return canvas;
};
