import { displace as displacePixels } from '../../filters/displace';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { displace } from './spec';

export const renderDisplace: LayerRenderer<typeof displace.props> = (
  input,
  props,
  context,
) => {
  const picture = props.photos[0] ? context.photo(props.photos[0]) : null;
  if (!picture) throw new Error('Pick the photo to displace by.');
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
