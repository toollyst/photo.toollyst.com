import { applyProfile, type Profile } from '../../adjust/profile';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { adjust } from './spec';

/** Per-channel lookup tables for everything that works on one channel at a time. */
function channelTables(props: {
  exposure: number;
  brightness: number;
  contrast: number;
  temperature: number;
  tint: number;
}) {
  const gain = 2 ** (props.exposure / 50);
  const lift = props.brightness * 1.02;
  const c = props.contrast * 2.55;
  const contrast = (259 * (c + 255)) / (255 * (259 - c));
  const warm = props.temperature * 0.4;
  const magenta = props.tint * 0.4;
  const tables = [
    new Uint8ClampedArray(256),
    new Uint8ClampedArray(256),
    new Uint8ClampedArray(256),
  ];
  const shift = [warm, -magenta, -warm];
  for (let v = 0; v < 256; v++) {
    const base = contrast * (v * gain + lift - 128) + 128;
    for (let ch = 0; ch < 3; ch++) tables[ch][v] = base + shift[ch];
  }
  return tables;
}

export const renderAdjust: LayerRenderer<typeof adjust.props> = (
  input,
  props,
) => {
  const values = [
    props.exposure,
    props.brightness,
    props.contrast,
    props.saturation,
    props.vibrance,
    props.temperature,
    props.tint,
  ];
  const profile = props.profile as Profile;
  const profiled = profile !== 'standard' && props.profileAmount > 0;
  const sliders = values.some((value) => value !== 0);
  if (!profiled && !sliders) return input;

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  // The profile first: the sliders work on its look, as in Lightroom.
  if (profiled) applyProfile(data, profile, props.profileAmount);
  if (!sliders) {
    context.putImageData(image, 0, 0);
    return canvas;
  }
  const [red, green, blue] = channelTables(props);
  const saturation = 1 + props.saturation / 100;
  const vibrance = props.vibrance / 100;
  const colorful = saturation !== 1 || vibrance !== 0;

  for (let i = 0; i < data.length; i += 4) {
    let r = red[data[i]];
    let g = green[data[i + 1]];
    let b = blue[data[i + 2]];
    if (colorful) {
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const factor = saturation * (1 + vibrance * (1 - (max - min) / 255));
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * factor;
      g = luma + (g - luma) * factor;
      b = luma + (b - luma) * factor;
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
