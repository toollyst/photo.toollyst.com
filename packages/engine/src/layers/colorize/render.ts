import {
  type ColorizeSettings,
  colorizeIsSlow,
  colorizePixels,
  colorizesNothing,
} from '../../filters/colorize';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { colorsOf } from './model';
import type { colorize } from './spec';

/**
 * The picture in color: the model's colors (when Auto color image) or its
 * own, the focal points and sliders over them, its lightness kept. The
 * model sees a 512 px gray copy either way, so a quick preview colors as
 * the full size does.
 */
export const renderColorize: LayerRenderer<typeof colorize.props> = async (
  input,
  props,
  context,
) => {
  const settings: ColorizeSettings = {
    auto: props.auto,
    points: props.points,
    saturation: props.saturation,
    cyanRed: props.cyanRed,
    magentaGreen: props.magentaGreen,
    yellowBlue: props.yellowBlue,
    artifacts: props.artifacts,
  };
  if (colorizesNothing(settings)) return input;
  if (colorizeIsSlow(settings.points)) context.status('Coloring…');
  const { width, height } = input;
  const [canvas, canvasContext] = createCanvas(width, height);
  canvasContext.drawImage(input, 0, 0);
  const picture = canvasContext.getImageData(0, 0, width, height);
  const pixels = { width, height, data: picture.data };
  const ab = settings.auto ? await colorsOf(pixels, context.status) : null;
  const colored = colorizePixels(pixels, ab, settings);
  picture.data.set(colored.data);
  canvasContext.putImageData(picture, 0, 0);
  return canvas;
};
