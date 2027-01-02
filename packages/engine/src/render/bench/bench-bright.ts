import {
  type BrightnessContrast,
  brightnessCurve,
} from '../../adjust/brightness-contrast';
import {
  type LevelsSettings,
  levelOf,
  levelsBounds,
} from '../../adjust/levels';
import { type PointColor, pointColorMove } from '../../adjust/point-color';
import {
  type InkShift,
  SELECTIVE_COLORS,
  selectiveColorOf,
  selectiveShifts,
} from '../../adjust/selective-color';
import { equalizedOf, equalizeLevels } from '../../adjust/tones';
import {
  type Calibration,
  calibratedLight,
  calibrationMatrix,
  shadowsTintOf,
} from '../../core/color/calibration';
import { toLinear, toSrgb } from '../../core/color/color-space';
import { adjustNumbers, slidColor } from '../../layers/adjust/sliders';
import {
  type HueSettings,
  hclOf,
  hueColor,
  rgbOfHcl,
} from '../../layers/hue/color';
import {
  hueSaturationColor,
  hueSaturationOf,
} from '../../layers/hue-saturation/color';
import { SELECTIVE_INKS } from '../../layers/selective-color/spec';
import { endsColor } from '../../layers/tone/curves';
import { gpuDevice } from '../gpu/device';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import type { GpuContext } from '../gpu/renderer';
import { exactGallery } from './bench-exact';
import { farthest, pictureOf } from './bench-pictures';

/*
 * Worker only. The tone and color layers, and the Filter Gallery, on a
 * picture past 0–1 (G2, RT-138): light brighter than white, colors below
 * black and past sRGB,
 * and HSL's ends exactly (most + least = 2). For each layer and a few of
 * its settings: how many values came out NaN or infinite (`… nonfinite`),
 * for a setting that brightens how far light past white came down
 * (`… darkened`), for a setting that keeps hues how many pixels turned
 * toward their complement (`… flipped`), and for the layers whose float
 * math the engine has on the CPU, how far the GPU is from it, in levels
 * of 255 (`exact bright …`). `bench.ts`'s `parityPart` runs it.
 */

/** A layer's GPU renderer at its defaults with `given` over them, laid over its input as a step lays it. */
export type BrightLayers = {
  layer(
    kind: string,
    given: Record<string, unknown>,
  ): ((input: Picture, context: GpuContext) => Promise<Picture>) | null;
  /** The settings `layer` gives it, as the layer reads them. */
  props(kind: string, given: Record<string, unknown>): Record<string, unknown>;
  context(device: GPUDevice): GpuContext;
};

type Case = {
  given: Record<string, unknown>;
  /** Raises every value it touches: light past white must not come down. */
  brightens?: boolean;
  /** Keeps each pixel's channels in their order: no hue may turn far. */
  keepsHue?: boolean;
};

const S = [0, 0, 1, 1];
const curves = (rgb: number[], red = S, green = S, blue = S) => ({
  curve: { rgb, red, green, blue },
});

/** Every tone and color layer with a GPU renderer, each with a few settings. */
export const BRIGHT_CASES: Record<string, Case[]> = {
  adjust: [
    { given: { exposure: 60 }, brightens: true, keepsHue: true },
    { given: { brightness: 40 }, brightens: true, keepsHue: true },
    { given: { contrast: 50, saturation: 40, vibrance: 80 }, keepsHue: true },
    { given: { vibrance: 100 }, keepsHue: true },
    { given: { saturation: -60, vibrance: -100 }, keepsHue: true },
    { given: { temperature: 40, tint: -30 } },
    { given: { profile: 'vivid', profileAmount: 150 } },
  ],
  balance: [
    { given: {} },
    { given: { area: { x: 0.5, y: 0, width: 0.5, height: 1 } } },
  ],
  'black-white': [
    { given: { reds: 120, blues: -50 } },
    { given: { tint: true, tintHue: 30, tintSaturation: 40 } },
  ],
  calibration: [
    { given: { shadowsTint: 80, redHue: 40 } },
    { given: { shadowsTint: -60, greenHue: -50, blueSaturation: -60 } },
  ],
  'channel-mixer': [
    { given: { redRed: 70, redGreen: 40 } },
    { given: { linear: true, greenBlue: -30, blueConstant: 20 } },
  ],
  'color-balance': [
    {
      given: {
        midtonesRed: 40,
        highlightsBlue: -30,
        preserveLuminosity: true,
      },
    },
    { given: { shadowsGreen: 50, preserveLuminosity: false } },
  ],
  'color-grading': [
    {
      given: {
        shadowsHue: 200,
        shadowsSaturation: 50,
        highlightsLuminance: 30,
      },
    },
    {
      given: { globalHue: 30, globalSaturation: 40, midtonesLuminance: -30 },
    },
  ],
  colorize: [{ given: {} }, { given: { cyanRed: 30, saturation: 30 } }],
  'assign-profile': [
    { given: { space: 'adobe-rgb' } },
    { given: { space: 'srgb', was: 'prophoto-rgb' } },
  ],
  'convert-profile': [
    { given: { space: 'adobe-rgb' } },
    { given: { space: 'prophoto-rgb' } },
  ],
  curve: [
    { given: curves([0, 0, 0.5, 0.7, 1, 1]), keepsHue: true },
    { given: curves([0, 0.1, 1, 0.9], [0, 0, 0.5, 0.6, 1, 1]) },
  ],
  duotone: [{ given: {} }, { given: { contrast: 60 } }],
  // Light past white is counted as white and carried straight on.
  equalize: [
    { given: { amount: 100 }, brightens: true },
    { given: { amount: 50 }, brightens: true },
  ],
  exposure: [
    { given: { exposure: 1.5 }, brightens: true, keepsHue: true },
    { given: { exposure: -2, offset: 0.02, gamma: 1.3 }, keepsHue: true },
  ],
  filter: [{ given: { look: 'vintage' } }, { given: { look: 'noir' } }],
  // Not a tone layer, but its effects work out the picture's light in
  // floats too: one through the oil paint and its edges, one adding grain
  // and glow, one lit by a texture, one displaced, and Paper Cutout's
  // median on the GPU (its posterize turns a sixteenth of a level of the
  // median's steps into a whole step, so it has no exact mirror).
  gallery: [
    { given: { effect: 'watercolor' } },
    { given: { effect: 'film-grain' } },
    { given: { effect: 'texturizer' } },
    { given: { effect: 'ocean-ripple' } },
    { given: { effect: 'cutout' } },
  ],
  'gradient-map': [
    { given: { from: '#202060', to: '#f0c040' } },
    { given: { reverse: true } },
  ],
  'hdr-toning': [
    {
      given: { exposure: 1, gamma: 1, detail: 0 },
      brightens: true,
      keepsHue: true,
    },
    { given: {}, keepsHue: true },
  ],
  'brightness-contrast': [
    { given: { brightness: 80 }, brightens: true, keepsHue: true },
    { given: { brightness: -60, contrast: 50 }, keepsHue: true },
    { given: { brightness: 40, contrast: 50, legacy: true }, keepsHue: true },
  ],
  'hue-saturation': [
    { given: { lightness: 60 }, brightens: true, keepsHue: true },
    { given: { lightness: -50 }, keepsHue: true },
    {
      given: { redsHue: 90, greensSaturation: 80, bluesLightness: -60 },
    },
    { given: { hue: -120, saturation: -40, yellowsLightness: 70 } },
  ],
  hue: [
    { given: { lightness: 60 }, brightens: true, keepsHue: true },
    { given: { lightness: 100 }, brightens: true, keepsHue: true },
    { given: { lightness: -50 }, keepsHue: true },
    { given: { shift: 120, saturation: 40 } },
    { given: { mode: 'colorize', color: 30, strength: 60 } },
  ],
  // Automatic is on by default: these are the points set by hand.
  levels: [
    { given: { auto: false, white: 200 }, brightens: true, keepsHue: true },
    {
      given: {
        auto: false,
        black: 30,
        gamma: 1.6,
        outputBlack: 20,
        outputWhite: 230,
      },
      keepsHue: true,
    },
    { given: { auto: false, gamma: 0.6 }, keepsHue: true },
    {
      given: {
        auto: false,
        redBlack: 20,
        redGamma: 1.4,
        greenWhite: 220,
        blueOutputWhite: 200,
      },
    },
    { given: { auto: false, black: 40, outputWhite: 230, hold: true } },
  ],
  lut: [{ given: {} }],
  mixer: [
    { given: { redHue: 40, blueSaturation: 60 } },
    { given: { greenLuminance: -50, orangeSaturation: -40 } },
  ],
  'photo-filter': [
    { given: {} },
    { given: { density: 80, preserveLuminosity: false } },
  ],
  'point-color': [
    { given: { color: '#3060c0', hue: -90, saturation: -100, range: 100 } },
    { given: { color: '#40a040', lightness: -100, saturation: 100 } },
    // A gray picked: the gray rows are in range, with no hue to turn.
    {
      given: {
        color: '#808080',
        hue: 90,
        saturation: 60,
        lightness: 30,
        range: 100,
      },
    },
  ],
  posterize: [{ given: { levels: 4 } }, { given: { levels: 12 } }],
  presence: [
    { given: { clarity: 60, texture: 40 }, keepsHue: true },
    { given: { clarity: -50 }, keepsHue: true },
    { given: { dehaze: 50 } },
  ],
  'selective-color': [
    { given: { method: 'absolute', whitesCyan: 50 } },
    { given: { whitesCyan: -50, redsBlack: 40 } },
    { given: { method: 'absolute', neutralsMagenta: -40, blacksYellow: 30 } },
  ],
  threshold: [{ given: { level: 128 } }, { given: { level: 200 } }],
  tone: [
    { given: { whites: 60 }, brightens: true, keepsHue: true },
    { given: { shadows: 50, highlights: -50 }, keepsHue: true },
    { given: { blacks: -40 }, keepsHue: true },
    { given: { blacks: -100 }, keepsHue: true },
  ],
  vignette: [
    {
      given: { amount: -60, style: 'highlight' },
      brightens: true,
      keepsHue: true,
    },
    { given: { amount: 60 }, keepsHue: true },
    { given: { amount: 50, style: 'color' }, keepsHue: true },
  ],
};

type Color = (rgb: readonly number[]) => number[];

/** sRGB's curve both ways, odd round 0, as the GPU's `linear_of` and `encoded_of`. */
const linearOf = (v: number) => Math.sign(v) * toLinear(Math.abs(v));
const encodedOf = (v: number) => Math.sign(v) * toSrgb(Math.abs(v));

/** The 8-bit levels of red, green and blue together, as the GPU counts them (`layers/equalize/gpu.ts`). */
function levelCounts(from: Float32Array) {
  // In 32-bit floats, as the shader's floor(v × 255 + 0.5).
  const f = Math.fround;
  const byte = (v: number) =>
    Math.floor(f(f(f(Math.min(1, Math.max(0, v))) * 255) + 0.5));
  const counts = new Float64Array(256);
  for (let i = 0; i < from.length; i += 4) {
    if (byte(from[i + 3]) === 0) continue;
    for (let c = 0; c < 3; c++) counts[byte(from[i + c])]++;
  }
  return counts;
}

/** The CPU's float math for a layer's settings on the picture `from`, where the engine has it. */
const MIRRORS: Record<
  string,
  (props: Record<string, unknown>, from: Float32Array) => Color | null
> = {
  adjust: (props) => {
    if (props.profile !== 'standard') return null;
    const numbers = adjustNumbers(props as Parameters<typeof adjustNumbers>[0]);
    return (rgb) => slidColor(rgb, numbers);
  },
  calibration: (props) => {
    const settings = props as Calibration;
    const m = calibrationMatrix(settings);
    const tint = shadowsTintOf(settings);
    return (rgb) => calibratedLight(rgb.map(linearOf), m, tint).map(encodedOf);
  },
  hue: (props) => (rgb) => hueColor(rgb, props as HueSettings),
  'brightness-contrast': (props) => {
    const curve = brightnessCurve(props as BrightnessContrast);
    return (rgb) => rgb.map(curve);
  },
  'hue-saturation': (props) => {
    const settings = hueSaturationOf(props);
    return (rgb) => hueSaturationColor(rgb, settings);
  },
  equalize: (props, from) => {
    const levels = equalizeLevels(
      levelCounts(from),
      Number(props.amount) / 100,
    );
    return (rgb) =>
      levels ? rgb.map((v) => equalizedOf(levels, v)) : [...rgb];
  },
  'point-color': (props) => {
    const move = pointColorMove(props as PointColor);
    return (rgb) => move(rgb.map(linearOf))?.map(encodedOf) ?? [...rgb];
  },
  // Whites and blacks alone: shadows and highlights read the area around.
  tone: (props) =>
    props.shadows || props.highlights
      ? null
      : (rgb) =>
          endsColor(
            rgb,
            Number(props.whites) / 100,
            Number(props.blacks) / 100,
          ),
  levels: (props) => {
    const settings = props as LevelsSettings;
    if (settings.auto) return null;
    const bounds = levelsBounds(settings, null, 1);
    return (rgb) =>
      rgb.map((v, c) => levelOf(v * 255, bounds[c], settings, c) / 255);
  },
  'selective-color': (props) => {
    const relative = props.method !== 'absolute';
    const colors = Object.fromEntries(
      SELECTIVE_COLORS.map((color) => [
        color,
        Object.fromEntries(
          SELECTIVE_INKS.map((ink) => [ink.key, props[`${color}${ink.id}`]]),
        ) as InkShift,
      ]),
    );
    const shifts = selectiveShifts({ colors, relative });
    return (rgb) => selectiveColorOf(rgb, shifts, relative);
  },
};

/**
 * The CPU's float math for a layer that reads neighbouring pixels, on the
 * whole picture `from`, where the engine has it: Filter Gallery effects
 * (`exactGallery`) but Paper Cutout's.
 */
const PICTURE_MIRRORS: Record<
  string,
  (
    props: Record<string, unknown>,
    from: Float32Array,
    width: number,
    height: number,
  ) => Float32Array | null
> = {
  gallery: (props, from, width, height) =>
    props.effect === 'cutout'
      ? null
      : exactGallery(props, from, width, height, null, 1),
};

/**
 * The picture past 0–1: on the left the bench's photo stretched to −0.6–2.6
 * (light past white, shadows below black, its colors as they were); on the
 * right colors round the wheel, lightness from below black to past white
 * down the rows (every 16th row on white's end exactly, and every 16th
 * from the 8th gray) and chroma up to 2.2, many past sRGB.
 */
export function brightPicture(
  photo: Float32Array,
  width: number,
  height: number,
) {
  const data = new Float32Array(width * height * 4);
  const half = Math.floor(width / 2);
  for (let y = 0; y < height; y++) {
    const l = y % 16 === 0 ? 1 : -0.3 + (2.8 * y) / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (x < half) {
        for (let c = 0; c < 3; c++) data[i + c] = photo[i + c] * 3.2 - 0.6;
      } else {
        const d = y % 16 === 8 ? 0 : (((x * 7 + y * 3) % 37) / 36) * 2.2;
        data.set(rgbOfHcl((x - half) / (width - half), d, l), i);
      }
      data[i + 3] = 1;
    }
  }
  return data;
}

/** Measures of one case's result `out` from `from`. */
function measured(from: Float32Array, out: Float32Array, kind: Case) {
  let nonfinite = 0;
  let darkened = 0;
  let flipped = 0;
  for (let i = 0; i < from.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      if (!Number.isFinite(out[i + c])) nonfinite++;
      if (kind.brightens && from[i + c] > 1) {
        darkened = Math.max(darkened, from[i + c] - out[i + c]);
      }
    }
    if (!kind.keepsHue) continue;
    const [h, d] = hclOf(from[i], from[i + 1], from[i + 2]);
    const [h2, d2] = hclOf(out[i], out[i + 1], out[i + 2]);
    if (d < 0.05 || d2 < 0.05) continue;
    const apart = Math.abs(h - h2) % 1;
    if (Math.min(apart, 1 - apart) > 0.25) flipped++;
  }
  return { nonfinite, darkened, flipped };
}

export async function parityBright(
  width: number,
  height: number,
  layers: BrightLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const photo = pictureOfBitmap(device, pictureOf(width, height));
  const data = brightPicture(await floatsOf(device, photo), width, height);
  closePicture(device, photo);
  const input = pictureOfFloats(device, width, height, data);
  // The floats as the GPU holds them.
  const from = await floatsOf(device, input);
  const context = layers.context(device);
  const out: Record<string, number> = {};
  try {
    for (const [kind, cases] of Object.entries(BRIGHT_CASES)) {
      for (const [n, entry] of cases.entries()) {
        const layer = layers.layer(kind, entry.given);
        if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
        const result = await layer(input, context);
        const floats = await floatsOf(device, result);
        if (result !== input) closePicture(device, result);
        const { nonfinite, darkened, flipped } = measured(from, floats, entry);
        out[`${kind} ${n} nonfinite`] = nonfinite;
        if (entry.brightens) out[`${kind} ${n} darkened`] = darkened;
        if (entry.keepsHue) out[`${kind} ${n} flipped`] = flipped;
        const whole = PICTURE_MIRRORS[kind]?.(
          layers.props(kind, entry.given),
          from,
          width,
          height,
        );
        if (whole) {
          out[`exact bright ${kind} ${n}`] = farthest(floats, whole);
          continue;
        }
        const mirror = MIRRORS[kind]?.(layers.props(kind, entry.given), from);
        if (!mirror) continue;
        const exact = new Float32Array(from.length);
        for (let i = 0; i < from.length; i += 4) {
          exact.set(mirror([from[i], from[i + 1], from[i + 2]]), i);
          exact[i + 3] = from[i + 3];
        }
        out[`exact bright ${kind} ${n}`] = farthest(floats, exact);
      }
    }
  } finally {
    closePicture(device, input);
  }
  return out;
}
