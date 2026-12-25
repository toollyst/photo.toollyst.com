import type { Size } from '../../core/types';
import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import {
  areaGains,
  endShift,
  endsChannel,
  lumaOf as luma,
  toneWidth,
} from './curves';
import type { tone } from './spec';

/** The long side of the brightness map shadows and highlights are judged by. */
const MAP_SIDE = 256;

/** How much each brightness (0–255) moves for whites and blacks, in 0–255 units. */
function endShifts(whites: number, blacks: number): Float32Array {
  const shifts = new Float32Array(256);
  for (let v = 0; v < 256; v++)
    shifts[v] = endShift(whites, blacks, v / 255) * 255;
  return shifts;
}

/** The blurred brightness of the photo, `of` this size, small: one value per map pixel. */
function brightnessMap(input: ImageBitmap, radius: number, of: Size) {
  const scale = Math.min(1, MAP_SIDE / Math.max(of.width, of.height));
  const [map, context] = createCanvas(
    Math.max(1, Math.round(of.width * scale)),
    Math.max(1, Math.round(of.height * scale)),
  );
  context.drawImage(input, 0, 0, map.width, map.height);
  // Areas, not single pixels: `radius` is a share of the long side.
  const blurred = blurCanvas(map, (radius / 100) * MAP_SIDE);
  const pixels = (
    blurred.getContext('2d') as OffscreenCanvasRenderingContext2D
  ).getImageData(0, 0, map.width, map.height).data;
  const values = new Float32Array(map.width * map.height);
  for (let i = 0; i < values.length; i++) {
    values[i] = luma(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);
  }
  return { values, width: map.width, height: map.height };
}

export const renderTone: LayerRenderer<typeof tone.props> = (
  input,
  props,
  { part },
) => {
  const shadows = props.shadows / 100;
  const highlights = props.highlights / 100;
  const whites = props.whites / 100;
  const blacks = props.blacks / 100;
  if (!shadows && !highlights && !whites && !blacks) return input;

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const { width, height } = canvas;
  const local = shadows !== 0 || highlights !== 0;
  // A part of the photo is judged by the map of the whole of it.
  const { x: left, y: top, whole } = part ?? { x: 0, y: 0, whole: canvas };
  const map = local
    ? brightnessMap(part?.overall ?? input, props.radius, whole)
    : null;
  const gains = areaGains(
    shadows,
    highlights,
    toneWidth(props.shadowsTone),
    toneWidth(props.highlightsTone),
  );
  const shifts = endShifts(whites, blacks);
  const ends = whites !== 0 || blacks !== 0;

  for (let y = 0; y < height; y++) {
    // Map row and weight for this pixel row, sampled between map pixels.
    let y0 = 0;
    let y1 = 0;
    let fy = 0;
    let mx = 0;
    if (map) {
      const my = Math.max(
        0,
        ((top + y + 0.5) * map.height) / whole.height - 0.5,
      );
      y0 = Math.floor(my);
      y1 = Math.min(map.height - 1, y0 + 1);
      fy = my - y0;
      mx = map.width / whole.width;
    }
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      if (map) {
        const px = Math.max(0, (left + x + 0.5) * mx - 0.5);
        const x0 = Math.floor(px);
        const x1 = Math.min(map.width - 1, x0 + 1);
        const fx = px - x0;
        const v = map.values;
        const above =
          v[y0 * map.width + x0] * (1 - fx) + v[y0 * map.width + x1] * fx;
        const below =
          v[y1 * map.width + x0] * (1 - fx) + v[y1 * map.width + x1] * fx;
        const gain = gains[Math.round(above * (1 - fy) + below * fy)];
        r *= gain;
        g *= gain;
        b *= gain;
      }
      if (ends) {
        const l = luma(r, g, b);
        const shift = shifts[Math.min(255, Math.max(0, Math.round(l)))];
        r = endsChannel(r, l, shift, 64);
        g = endsChannel(g, l, shift, 64);
        b = endsChannel(b, l, shift, 64);
      }
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
