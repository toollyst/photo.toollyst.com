import type { Size } from '../../core/types';
import {
  displacedPart,
  displace as displacePixels,
} from '../../filters/displace';
import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import { drawnBox } from '../../render/screen/drawn';
import type { PixelBox } from '../../retouch/pixels';
import type { LayerRenderer } from '../define';
import type { displace } from './spec';

type Props = Parameters<LayerRenderer<typeof displace.props>>[1];

/** The last map's average red and green: what is moved over a picture asks for the same one's each time. */
let known: { of: WeakRef<ImageBitmap>; average: [number, number] } | null =
  null;
/** The long side of the copy it is taken on: as true as all of a photo's pixels. */
const ENOUGH = 1024;

function averageOf(read: ImageBitmap): [number, number] {
  if (known?.of.deref() === read) return known.average;
  const by = Math.min(1, ENOUGH / Math.max(read.width, read.height));
  const width = Math.max(1, Math.round(read.width * by));
  const height = Math.max(1, Math.round(read.height * by));
  const [, small] = createCanvas(width, height);
  small.drawImage(read, 0, 0, width, height);
  const { data } = small.getImageData(0, 0, width, height);
  const sum = [0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    sum[0] += data[i];
    sum[1] += data[i + 1];
    n++;
  }
  const average: [number, number] = n ? [sum[0] / n, sum[1] / n] : [128, 128];
  known = { of: new WeakRef(read), average };
  return average;
}

/** `box` cut from a picture and blurred, with what is round it in the blur: its place in the picture, and it. */
function smoothed(read: ImageBitmap, box: PixelBox, radius: number) {
  // As far as three box blurs reach, on whole steps of the blur's small copy.
  const STEP = 64;
  const reach = Math.ceil(radius * 4) + STEP;
  const x = Math.max(0, Math.floor((box.x - reach) / STEP) * STEP);
  const y = Math.max(0, Math.floor((box.y - reach) / STEP) * STEP);
  const width = Math.min(read.width, box.x + box.width + reach) - x;
  const height = Math.min(read.height, box.y + box.height + reach) - y;
  const [part, context] = createCanvas(width, height);
  context.drawImage(read, -x, -y);
  return { x, y, picture: blurCanvas(part, radius) };
}

/** The map's light over `part` of a picture that size. */
function lightsOver(
  read: ImageBitmap,
  { smooth, fit, centered }: Props,
  scale: number,
  { width, height }: Size,
  part: PixelBox,
) {
  const [, map] = createCanvas(part.width, part.height);
  map.translate(-part.x, -part.y);
  const radius = smooth * scale;
  if (fit === 'tile') {
    const picture = smooth > 0 ? blurCanvas(read, radius) : read;
    // Tiled at its own size in the full picture: smaller in a preview.
    const w = Math.max(1, picture.width * scale);
    const h = Math.max(1, picture.height * scale);
    for (let y = 0; y < height; y += h) {
      for (let x = 0; x < width; x += w) map.drawImage(picture, x, y, w, h);
    }
  } else {
    map.scale(width / read.width, height / read.height);
    if (smooth > 0) {
      const across = read.width / width;
      const down = read.height / height;
      const x = Math.floor(part.x * across);
      const y = Math.floor(part.y * down);
      const under = {
        x,
        y,
        width: Math.ceil((part.x + part.width) * across) - x,
        height: Math.ceil((part.y + part.height) * down) - y,
      };
      const { picture, ...at } = smoothed(read, under, radius);
      map.drawImage(picture, at.x, at.y);
    } else map.drawImage(read, 0, 0);
  }
  const lights = map.getImageData(0, 0, part.width, part.height).data;
  if (centered) {
    // Its average moved to middle gray.
    const [red, green] = averageOf(read);
    for (let i = 0; i < lights.length; i += 4) {
      lights[i] += 128 - red;
      lights[i + 1] += 128 - green;
    }
  }
  return lights;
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
  const { horizontal, vertical } = props;
  if (!horizontal && !vertical) return input;
  const { width, height } = input;
  const [canvas, pixels] = createCanvas(width, height);
  pixels.drawImage(input, 0, 0);
  const { data } = pixels.getImageData(0, 0, width, height);
  const drawn = drawnBox(data, width, height);
  if (!drawn) return input;
  const edge = props.edges === 'wrap' ? 'wrap' : 'repeat';
  const { scale } = context;
  const part = displacedPart(drawn, input, horizontal, vertical, edge, scale);
  const lights = lightsOver(read, props, scale, input, part);
  const moved = displacePixels(
    { data, width, height },
    { data: lights, width: part.width, height: part.height },
    horizontal,
    vertical,
    edge,
    scale,
    part,
  );
  pixels.putImageData(
    new ImageData(moved as Uint8ClampedArray<ArrayBuffer>, part.width),
    part.x,
    part.y,
  );
  return canvas;
};
