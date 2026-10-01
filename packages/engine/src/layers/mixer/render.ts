import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { MIXER_BANDS, mixer } from './spec';

/** Steps around the color wheel the band tables are sampled at. */
const BINS = 720;
/** How far a hue slider at ±100 turns its color, in degrees. */
const MAX_TURN = 30;
/** How much a luminance slider at ±100 changes brightness. */
const MAX_LIGHT = 0.6;

type Props = Parameters<LayerRenderer<typeof mixer.props>>[1];

/**
 * Hue turn (0–1 of the wheel), saturation and luminance change for each hue.
 * Between two band centers the settings blend smoothly, so no edge shows
 * where one band ends.
 */
function bandTables(props: Props) {
  const turn = new Float32Array(BINS);
  const saturate = new Float32Array(BINS);
  const light = new Float32Array(BINS);
  const count = MIXER_BANDS.length;
  for (let bin = 0; bin < BINS; bin++) {
    const hue = (bin / BINS) * 360;
    let i = count - 1;
    while (i > 0 && MIXER_BANDS[i].hue > hue) i--;
    const from = MIXER_BANDS[i];
    const to = MIXER_BANDS[(i + 1) % count];
    const span = (to.hue - from.hue + 360) % 360;
    const t = ((hue - from.hue + 360) % 360) / span;
    const w = t * t * (3 - 2 * t);
    const mix = (channel: 'Hue' | 'Saturation' | 'Luminance') =>
      (props[`${from.id}${channel}`] * (1 - w) +
        props[`${to.id}${channel}`] * w) /
      100;
    turn[bin] = (mix('Hue') * MAX_TURN) / 360;
    saturate[bin] = mix('Saturation');
    light[bin] = mix('Luminance') * MAX_LIGHT;
  }
  return { turn, saturate, light };
}

/** One HSL channel (hue offset `t`) back to 0–1. */
function channel(p: number, q: number, t: number) {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

export const renderMixer: LayerRenderer<typeof mixer.props> = (
  input,
  props,
) => {
  const keys = Object.keys(mixer.props) as (keyof typeof mixer.props)[];
  if (keys.every((key) => !props[key])) return input;

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const { turn, saturate, light } = bandTables(props);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 1 / 255) continue;
    let h =
      max === r
        ? (g - b) / d + (g < b ? 6 : 0)
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
    h /= 6;
    const bin = Math.min(BINS - 1, Math.floor(h * BINS));
    // Near-gray pixels have no clear color, so they move little.
    const t = Math.min(1, Math.max(0, (d - 0.02) / 0.2));
    const colorful = t * t * (3 - 2 * t);
    if (!colorful) continue;

    let nr = r;
    let ng = g;
    let nb = b;
    const turned = turn[bin] * colorful;
    if (turned) {
      const l = (max + min) / 2;
      const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      nr = channel(p, q, h + turned + 1 / 3);
      ng = channel(p, q, h + turned);
      nb = channel(p, q, h + turned - 1 / 3);
    }
    // Saturation scales the distance from gray, so faint tints stay faint.
    const y = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
    const chroma = Math.max(0, 1 + saturate[bin] * colorful);
    // Brightness changes by scaling, so the new color keeps its hue.
    const gain = (1 + light[bin] * colorful) * 255;
    data[i] = (y + (nr - y) * chroma) * gain;
    data[i + 1] = (y + (ng - y) * chroma) * gain;
    data[i + 2] = (y + (nb - y) * chroma) * gain;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
