import { displace as displacePixels } from '../../filters/displace';
import { blurCanvas } from '../../render/blur';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { displace } from './spec';

/** The map's red and green moved so their averages are middle gray. */
function centered(lights: Uint8ClampedArray) {
  const sum = [0, 0];
  let n = 0;
  for (let i = 0; i < lights.length; i += 4) {
    if (lights[i + 3] === 0) continue;
    sum[0] += lights[i];
    sum[1] += lights[i + 1];
    n++;
  }
  if (!n) return;
  const shift = [128 - sum[0] / n, 128 - sum[1] / n];
  for (let i = 0; i < lights.length; i += 4) {
    lights[i] += shift[0];
    lights[i + 1] += shift[1];
  }
}

export const renderDisplace: LayerRenderer<typeof displace.props> = (
  input,
  props,
  context,
) => {
  // Under a layer, the picture under it; elsewhere the input is it.
  const read =
    props.from === 'under'
      ? (context.under ?? input)
      : props.photos[0]
        ? context.photo(props.photos[0])
        : null;
  if (!read) throw new Error('Pick the photo to displace by.');
  const picture =
    props.smooth > 0 ? blurCanvas(read, props.smooth * context.scale) : read;
  const { width, height } = input;
  const [, map] = createCanvas(width, height);
  if (props.fit === 'tile') {
    // Tiled at its own size in the full picture: smaller in a preview.
    const w = Math.max(1, picture.width * context.scale);
    const h = Math.max(1, picture.height * context.scale);
    for (let y = 0; y < height; y += h) {
      for (let x = 0; x < width; x += w) map.drawImage(picture, x, y, w, h);
    }
  } else map.drawImage(picture, 0, 0, width, height);
  const lights = map.getImageData(0, 0, width, height).data;
  if (props.centered) centered(lights);

  return withPixels(input, (data) => {
    data.set(
      displacePixels(
        { data: Uint8ClampedArray.from(data), width, height },
        { data: lights, width, height },
        props.horizontal,
        props.vertical,
        props.edges === 'wrap' ? 'wrap' : 'repeat',
        context.scale,
      ),
    );
  });
};
