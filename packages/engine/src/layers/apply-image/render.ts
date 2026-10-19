import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { applyImage } from './spec';

const CHANNEL = { red: 0, green: 1, blue: 2 } as const;

/**
 * The source's channel as a picture: the whole RGB, one channel or the gray
 * (Photoshop's 0.3, 0.59, 0.11) as gray, or the transparency as gray. The
 * engine blends it over the input by the layer's blend mode.
 */
export const renderApplyImage: LayerRenderer<typeof applyImage.props> = (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  let source: CanvasImageSource = input;
  if (props.source === 'photo') {
    const picture = props.photos[0] ? context.photo(props.photos[0]) : null;
    if (!picture) throw new Error('Pick the photo to take the channel from.');
    source = picture;
  }
  const [canvas, ctx] = createCanvas(width, height);
  ctx.drawImage(source, 0, 0, width, height);
  if (props.channel === 'rgb' && !props.invert) return canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  const one = CHANNEL[props.channel as keyof typeof CHANNEL];
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];
    if (one !== undefined) {
      r = g = b = data[i + one];
    } else if (props.channel === 'gray') {
      r = g = b = Math.round(0.3 * r + 0.59 * g + 0.11 * b);
    } else if (props.channel === 'alpha') {
      r = g = b = data[i + 3];
      data[i + 3] = 255;
    }
    if (props.invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
};
