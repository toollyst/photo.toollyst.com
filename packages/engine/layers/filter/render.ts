import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { filter } from './spec';

type Triple = [number, number, number];

/** A look: a color matrix, then per-channel tone curves. */
type Look = {
  /** 1 keeps saturation. Applied before `matrix`. */
  saturation?: number;
  /** Row-major 3×3. */
  matrix?: number[];
  offset?: Triple;
  contrast?: number;
  /** Output value for black, per channel. */
  lift?: Triple;
  /** Output value for white, per channel. */
  gain?: Triple;
};

const LUMA = [0.2126, 0.7152, 0.0722];
const GRAY = [...LUMA, ...LUMA, ...LUMA];

const LOOKS: Record<string, Look> = {
  bw: { matrix: GRAY, contrast: 1.08 },
  noir: { matrix: GRAY, contrast: 1.45, lift: [4, 4, 4] },
  sepia: {
    matrix: [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131],
  },
  vintage: {
    saturation: 0.75,
    offset: [12, 4, -10],
    contrast: 0.95,
    lift: [30, 22, 18],
    gain: [245, 238, 220],
  },
  film: {
    saturation: 0.9,
    contrast: 1.06,
    lift: [14, 18, 24],
    gain: [252, 246, 232],
  },
  fade: {
    saturation: 0.85,
    contrast: 0.92,
    lift: [40, 40, 40],
    gain: [235, 235, 235],
  },
  golden: { saturation: 1.1, offset: [20, 8, -18], gain: [255, 245, 225] },
  warm: { offset: [14, 4, -14] },
  cool: { offset: [-12, 0, 16] },
  vivid: { saturation: 1.35, contrast: 1.12 },
  chrome: { saturation: 1.15, contrast: 1.2, offset: [-4, 0, 6] },
  invert: { matrix: [-1, 0, 0, 0, -1, 0, 0, 0, -1], offset: [255, 255, 255] },
};

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function multiply(a: number[], b: number[]): number[] {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out.push(
        a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c],
      );
    }
  }
  return out;
}

function saturationMatrix(s: number): number[] {
  return IDENTITY.map((value, i) => (1 - s) * LUMA[i % 3] + s * value);
}

function curves(look: Look): Uint8ClampedArray[] {
  const contrast = look.contrast ?? 1;
  const lift = look.lift ?? [0, 0, 0];
  const gain = look.gain ?? [255, 255, 255];
  return [0, 1, 2].map((channel) => {
    const table = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const c = (v - 128) * contrast + 128;
      table[v] = lift[channel] + (c / 255) * (gain[channel] - lift[channel]);
    }
    return table;
  });
}

export const renderFilter: LayerRenderer<typeof filter.props> = (
  input,
  props,
) => {
  const look = LOOKS[props.look];
  if (!look || props.amount === 0) return input;
  const matrix = multiply(
    look.matrix ?? IDENTITY,
    saturationMatrix(look.saturation ?? 1),
  );
  const offset = look.offset ?? [0, 0, 0];
  const [red, green, blue] = curves(look);
  const mix = props.amount / 100;

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const nr =
      red[clamp(matrix[0] * r + matrix[1] * g + matrix[2] * b + offset[0])];
    const ng =
      green[clamp(matrix[3] * r + matrix[4] * g + matrix[5] * b + offset[1])];
    const nb =
      blue[clamp(matrix[6] * r + matrix[7] * g + matrix[8] * b + offset[2])];
    data[i] = r + (nr - r) * mix;
    data[i + 1] = g + (ng - g) * mix;
    data[i + 2] = b + (nb - b) * mix;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
