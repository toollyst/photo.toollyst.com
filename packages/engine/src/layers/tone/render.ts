import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { tone } from './spec';

/** The long side of the brightness map shadows and highlights are judged by. */
const MAP_SIDE = 256;

const luma = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Gain for each brightness of the area around a pixel (0–255). Shadows move
 * dark areas and highlights bright ones, so a pixel keeps its contrast with
 * its neighbours. The curve always rises: a darker area never ends up
 * brighter than a lighter one.
 */
function areaGains(
  shadows: number,
  highlights: number,
  shadowsWidth = 0.6,
  highlightsWidth = 0.6,
): Float32Array {
  // The largest strengths that keep the curve's slope at 1/4 or more at the
  // usual width of 0.6; other widths are held to that slope below.
  const lift = shadows > 0 ? 2 : 0.75;
  const pull = 0.375;
  const gains = new Float32Array(256);
  let last = 0;
  for (let v = 0; v < 256; v++) {
    const b = Math.max(v / 255, 0.02);
    const dark = Math.max(0, 1 - b / shadowsWidth) ** 2;
    const bright =
      Math.max(0, (b - (1 - highlightsWidth)) / highlightsWidth) ** 2;
    const target = Math.max(
      v === 0 ? 0 : last + 0.25 / 255,
      b + shadows * lift * b * dark + highlights * pull * 0.6 * bright,
    );
    last = target;
    gains[v] = target / b;
  }
  return gains;
}

/** A Tone slider (0–100, 50 the usual) as the share of tones it reaches. */
const toneWidth = (tone: number) => 0.2 + (tone / 100) * 0.8;

/** How much each brightness (0–255) moves for whites and blacks, in 0–255 units. */
function endShifts(whites: number, blacks: number): Float32Array {
  const shifts = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const l = v / 255;
    shifts[v] = (whites * 0.3 * l ** 3 + blacks * 0.3 * (1 - l) ** 3) * 255;
  }
  return shifts;
}

/** The blurred brightness of the photo, small: one value per map pixel. */
function brightnessMap(input: ImageBitmap, radius: number) {
  const scale = Math.min(1, MAP_SIDE / Math.max(input.width, input.height));
  const [map, context] = createCanvas(
    Math.max(1, Math.round(input.width * scale)),
    Math.max(1, Math.round(input.height * scale)),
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

export const renderTone: LayerRenderer<typeof tone.props> = (input, props) => {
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
  const map = local ? brightnessMap(input, props.radius) : null;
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
      const my = Math.max(0, ((y + 0.5) * map.height) / height - 0.5);
      y0 = Math.floor(my);
      y1 = Math.min(map.height - 1, y0 + 1);
      fy = my - y0;
      mx = map.width / width;
    }
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      if (map) {
        const px = Math.max(0, (x + 0.5) * mx - 0.5);
        const x0 = Math.floor(px);
        const x1 = Math.min(map.width - 1, x0 + 1);
        const fx = px - x0;
        const v = map.values;
        const top =
          v[y0 * map.width + x0] * (1 - fx) + v[y0 * map.width + x1] * fx;
        const bottom =
          v[y1 * map.width + x0] * (1 - fx) + v[y1 * map.width + x1] * fx;
        const gain = gains[Math.round(top * (1 - fy) + bottom * fy)];
        r *= gain;
        g *= gain;
        b *= gain;
      }
      if (ends) {
        const l = luma(r, g, b);
        const shift = shifts[Math.min(255, Math.max(0, Math.round(l)))];
        // Scale bright pixels to keep their color; shift dark ones evenly so
        // their noise isn't multiplied. Both move brightness by `shift`.
        const scaled = l > 0 ? Math.min(1, l / 64) : 0;
        const gain = scaled ? (l + shift) / l : 1;
        r = scaled * r * gain + (1 - scaled) * (r + shift);
        g = scaled * g * gain + (1 - scaled) * (g + shift);
        b = scaled * b * gain + (1 - scaled) * (b + shift);
      }
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
