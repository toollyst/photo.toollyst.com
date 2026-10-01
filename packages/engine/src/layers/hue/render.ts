import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { hue } from './spec';

/** HSL (h in 0–1) to RGB (0–255). */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255];
}

export const renderHue: LayerRenderer<typeof hue.props> = (input, props) => {
  const shifting = props.mode === 'shift';
  if (shifting && !props.shift && !props.saturation && !props.lightness) {
    return input;
  }
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const turn = props.shift / 360;
  const saturate = 1 + props.saturation / 100;
  const tint = props.color / 360;
  const strength = props.strength / 100;
  const light = props.lightness / 100;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h =
        max === r
          ? (g - b) / d + (g < b ? 6 : 0)
          : max === g
            ? (b - r) / d + 2
            : (r - g) / d + 4;
      h /= 6;
    }
    if (shifting) {
      h = (h + turn + 1) % 1;
      s = Math.min(1, s * saturate);
    } else {
      h = tint;
      s = strength;
    }
    l = light >= 0 ? l + (1 - l) * light : l * (1 + light);
    const [nr, ng, nb] = hslToRgb(h, s, l);
    data[i] = nr;
    data[i + 1] = ng;
    data[i + 2] = nb;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
