import {
  type Curve,
  curveFunction,
  type FormValues,
  hsbOf,
  isFlatParametric,
  LEVELS_CHANNELS,
  layerSpecs,
  MAX_CURVE_POINTS,
  noiseGradientValues,
  type ParametricCurve,
  PHOTO_FILTERS,
  type PropSchema,
  parametricSamples,
} from '@photo/engine';

import { colorFromPsd, type PsdColor } from './psd';
import { noiseGradientFromPsd, type PsdNoise } from './psd-style';

/*
 * A Photoshop adjustment layer as the adjustment layers here that do the
 * same (pure): Levels, Curves, Exposure, Brightness/Contrast, Vibrance,
 * Hue/Saturation, Color Balance, Black & White, Photo Filter, Channel
 * Mixer, Color Lookup (a .cube), Invert, Posterize, Threshold, Gradient
 * Map and Selective Color, each one layer with the same numbers.
 */

/** One layer an adjustment becomes: its kind (`layer:<kind>`) and values. */
export type AdjustmentLayer = { toolId: string; values: FormValues };

type Levels = {
  shadowInput: number;
  highlightInput: number;
  shadowOutput: number;
  highlightOutput: number;
  midtoneInput: number;
};
type CurvePoints = { input: number; output: number }[];
type Hsl = { hue: number; saturation: number; lightness: number };
type HueRange = Hsl & { a: number; b: number; c: number; d: number };
type Balance = { cyanRed: number; magentaGreen: number; yellowBlue: number };
type Mix = { red: number; green: number; blue: number; constant: number };
type Cmyk = { c: number; m: number; y: number; k: number };

/** What of ag-psd's adjustment layers is read here. */
export type PsdAdjustment = { type: string } & Partial<{
  // brightness/contrast
  brightness: number;
  contrast: number;
  useLegacy: boolean;
  // levels, curves: the composite first, then each of the file's channels
  channels: (Levels | CurvePoints)[];
  /** Curves drawn with the pencil: 256 levels a channel, in place of `channels`. */
  values: number[][];
  // channel mixer
  red: Mix;
  green: Mix;
  blue: Mix;
  gray: Mix;
  monochrome: boolean;
  // exposure
  exposure: number;
  offset: number;
  gamma: number;
  // vibrance
  vibrance: number;
  saturation: number;
  // hue/saturation (also selective color's and black & white's colors)
  colorize: boolean;
  colorization: Hsl;
  master: Hsl;
  reds: HueRange | Cmyk | number;
  yellows: HueRange | Cmyk | number;
  greens: HueRange | Cmyk | number;
  cyans: HueRange | Cmyk | number;
  blues: HueRange | Cmyk | number;
  magentas: HueRange | Cmyk | number;
  whites: Cmyk;
  neutrals: Cmyk;
  blacks: Cmyk;
  mode: 'relative' | 'absolute';
  // color balance
  shadows: Balance;
  midtones: Balance;
  highlights: Balance;
  preserveLuminosity: boolean;
  // black & white
  useTint: boolean;
  tintColor: PsdColor;
  // photo filter
  color: PsdColor;
  density: number;
  // color lookup
  lutFormat: string;
  lut3DFileData: Uint8Array;
  lut3DFileName: string;
  name: string;
  // posterize, threshold
  levels: number;
  level: number;
  // gradient map
  gradientType: 'solid' | 'noise';
  reverse: boolean;
  colorStops: { color: PsdColor; location: number }[];
}> &
  PsdNoise;

const clamp = (n: number, low: number, high: number) =>
  Math.min(high, Math.max(low, n));
const round = (n: number, places = 0) =>
  Math.round(n * 10 ** places) / 10 ** places;

const NO_LEVELS: Levels = {
  shadowInput: 0,
  highlightInput: 255,
  shadowOutput: 0,
  highlightOutput: 255,
  midtoneInput: 1,
};

const isLevels = (value: unknown): value is Levels =>
  !!value && typeof value === 'object' && 'shadowInput' in value;

const curvePoints = (points: unknown): number[] =>
  Array.isArray(points) && points.length >= 2
    ? [...(points as CurvePoints)]
        .sort((a, b) => a.input - b.input)
        .flatMap((point) => [
          round(clamp(point.input, 0, 255) / 255, 4),
          round(clamp(point.output, 0, 255) / 255, 4),
        ])
    : [0, 0, 1, 1];

/**
 * A curve of 256 levels as the points of one (`free`, as Photoshop bends
 * it, or not): `first`, then the place the curve through them is furthest
 * off, until it is within a level everywhere or a curve has all it keeps.
 */
function pointsOf(
  table: ArrayLike<number>,
  free: boolean,
  first: readonly number[] = [0, 255],
): number[] {
  const at = [...first];
  for (;;) {
    const points = at.flatMap((v) => [
      round(v / 255, 4),
      round(clamp(table[v], 0, 255) / 255, 4),
    ]);
    if (at.length >= MAX_CURVE_POINTS) return points;
    const through = curveFunction(points, free);
    let [worst, off] = [-1, 1];
    for (let v = 1; v < 255; v++) {
      const away = Math.abs(through(v / 255) * 255 - table[v]);
      // Beside another point it would make a cliff.
      if (away > off && at.every((kept) => Math.abs(kept - v) > 3)) {
        [worst, off] = [v, away];
      }
    }
    if (worst < 0) return points;
    at.push(worst);
    at.sort((a, b) => a - b);
  }
}

/** The curve of the file's channel `k` (0 the composite) as points. */
const curveOf = (adjustment: PsdAdjustment, k: number): number[] => {
  const drawn = adjustment.values?.[k];
  return drawn?.length === 256
    ? pointsOf(drawn, false)
    : curvePoints(adjustment.channels?.[k]);
};

/** Without the numbers of single channels and colors that are as they start. */
const saidOnly = (kind: 'levels' | 'hue-saturation', values: FormValues) => {
  const { props } = layerSpecs[kind];
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => {
      const spec = (props as PropSchema)[key];
      const single = /^(red|green|blue|yellow|cyan|magenta)/.test(key);
      return !single || !('default' in spec) || spec.default !== value;
    }),
  );
};

/** The composite's levels, then each channel's own. */
function levelsFrom(adjustment: PsdAdjustment): AdjustmentLayer[] {
  const values: FormValues = { auto: false, hold: true };
  ['', ...LEVELS_CHANNELS].forEach((channel, k) => {
    const file = adjustment.channels?.[k];
    const own = isLevels(file) ? file : NO_LEVELS;
    const key = (end: string) =>
      channel + (channel ? end : end[0].toLowerCase() + end.slice(1));
    values[key('Black')] = clamp(own.shadowInput, 0, 253);
    values[key('White')] = clamp(own.highlightInput, 2, 255);
    values[key('Gamma')] = round(clamp(own.midtoneInput || 1, 0.1, 9.99), 2);
    values[key('OutputBlack')] = clamp(own.shadowOutput, 0, 255);
    values[key('OutputWhite')] = clamp(own.highlightOutput, 0, 255);
  });
  return one('levels', saidOnly('levels', values));
}

/** A hue (degrees) as the brightest color of it. */
function hueColor(hue: number): string {
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const [r, g, b] =
    h < 1
      ? [1, x, 0]
      : h < 2
        ? [x, 1, 0]
        : h < 3
          ? [0, 1, x]
          : h < 4
            ? [0, x, 1]
            : h < 5
              ? [x, 0, 1]
              : [1, 0, x];
  return colorFromPsd({ r: r * 255, g: g * 255, b: b * 255 });
}

const HUE_RANGES = [
  'reds',
  'yellows',
  'greens',
  'cyans',
  'blues',
  'magentas',
] as const;

function hueFrom(adjustment: PsdAdjustment): AdjustmentLayer[] {
  if (adjustment.colorize) {
    const { hue, saturation, lightness } = adjustment.colorization ?? {
      hue: 0,
      saturation: 25,
      lightness: 0,
    };
    return one('hue', {
      mode: 'colorize',
      color: clamp(hue, 0, 360),
      strength: clamp(saturation, 0, 100),
      lightness: clamp(lightness, -100, 100),
    });
  }
  const { master } = adjustment;
  const values: FormValues = {
    hue: clamp(master?.hue ?? 0, -180, 180),
    saturation: clamp(master?.saturation ?? 0, -100, 100),
    lightness: clamp(master?.lightness ?? 0, -100, 100),
  };
  for (const key of HUE_RANGES) {
    const range = adjustment[key] as HueRange | undefined;
    if (!range) continue;
    values[`${key}Hue`] = clamp(range.hue, -180, 180);
    values[`${key}Saturation`] = clamp(range.saturation, -100, 100);
    values[`${key}Lightness`] = clamp(range.lightness, -100, 100);
    values[`${key}From`] = clamp(range.a, 0, 360);
    values[`${key}Full`] = clamp(range.b, 0, 360);
    values[`${key}Fades`] = clamp(range.c, 0, 360);
    values[`${key}To`] = clamp(range.d, 0, 360);
  }
  return one('hue-saturation', saidOnly('hue-saturation', values));
}

const one = (kind: string, values: FormValues): AdjustmentLayer[] => [
  { toolId: `layer:${kind}`, values },
];

/**
 * The layers an adjustment layer of a Photoshop file becomes, in order;
 * null for one that can't come in (said by `skip`).
 */
export function adjustmentFromPsd(
  adjustment: PsdAdjustment,
  skip: (phrase: string) => void,
  lut?: string,
): AdjustmentLayer[] | null {
  const a = adjustment;
  switch (a.type) {
    case 'brightness/contrast':
      return one('brightness-contrast', {
        brightness: clamp(a.brightness ?? 0, -150, 150),
        contrast: clamp(a.contrast ?? 0, -100, 100),
        legacy: a.useLegacy === true,
      });
    case 'levels':
      return levelsFrom(a);
    case 'curves':
      return one('curve', {
        curve: {
          rgb: curveOf(a, 0),
          red: curveOf(a, 1),
          green: curveOf(a, 2),
          blue: curveOf(a, 3),
        },
        // Photoshop's curve; the pencil's is points of ours near it.
        free: !a.values,
      });
    case 'exposure':
      // Kept as 32-bit floats: to the places Photoshop shows.
      return one('exposure', {
        exposure: round(clamp(a.exposure ?? 0, -20, 20), 2),
        offset: round(clamp(a.offset ?? 0, -0.5, 0.5), 4),
        gamma: round(clamp(a.gamma ?? 1, 0.01, 9.99), 2),
      });
    case 'vibrance':
      return one('adjust', {
        vibrance: clamp(a.vibrance ?? 0, -100, 100),
        saturation: clamp(a.saturation ?? 0, -100, 100),
      });
    case 'hue/saturation':
      return hueFrom(a);
    case 'color balance': {
      const values: FormValues = {
        preserveLuminosity: a.preserveLuminosity !== false,
      };
      for (const range of ['shadows', 'midtones', 'highlights'] as const) {
        const own = a[range];
        values[`${range}Red`] = clamp(own?.cyanRed ?? 0, -100, 100);
        values[`${range}Green`] = clamp(own?.magentaGreen ?? 0, -100, 100);
        values[`${range}Blue`] = clamp(own?.yellowBlue ?? 0, -100, 100);
      }
      return one('color-balance', values);
    }
    case 'black & white': {
      const values: FormValues = {};
      for (const key of HUE_RANGES) {
        const weight = a[key];
        if (typeof weight === 'number') {
          values[key] = clamp(weight, -200, 300);
        }
      }
      if (a.useTint) {
        const tint = colorFromPsd(a.tintColor ?? { r: 0xe1, g: 0xd3, b: 0xb3 });
        const n = Number.parseInt(tint.slice(1), 16);
        const [hue, saturation] = hsbOf(
          (n >> 16) & 255,
          (n >> 8) & 255,
          n & 255,
        );
        values.tint = true;
        values.tintHue = round(hue);
        values.tintSaturation = round(saturation);
      }
      return one('black-white', values);
    }
    case 'photo filter':
      return one('photo-filter', {
        filter: 'custom',
        color: colorFromPsd(a.color ?? { r: 0xec, g: 0x8a, b: 0 }),
        density: clamp(a.density ?? 25, 0, 100),
        preserveLuminosity: a.preserveLuminosity !== false,
      });
    case 'channel mixer': {
      const values: FormValues = { monochrome: a.monochrome === true };
      // A monochrome mix is one gray output, which is the red row here.
      const rows = a.monochrome
        ? [['red', a.gray]]
        : [
            ['red', a.red],
            ['green', a.green],
            ['blue', a.blue],
          ];
      for (const [output, mix] of rows as [string, Mix | undefined][]) {
        if (!mix) continue;
        values[`${output}Red`] = clamp(mix.red, -200, 200);
        values[`${output}Green`] = clamp(mix.green, -200, 200);
        values[`${output}Blue`] = clamp(mix.blue, -200, 200);
        values[`${output}Constant`] = clamp(mix.constant, -200, 200);
      }
      return one('channel-mixer', values);
    }
    case 'color lookup': {
      // Its table is the asset the window kept (`psdPixels`, `psdLutBytes`);
      // without it (a file that doesn't read) it is said, never a blank look.
      if (a.lutFormat === 'cube' && a.lut3DFileData?.length && lut) {
        return one('lut', {
          lut: {
            name: a.lut3DFileName || a.name || 'Color lookup',
            asset: lut,
          },
        });
      }
      skip('color lookups other than .cube files');
      return null;
    }
    case 'invert':
      return one('filter', { look: 'invert', amount: 100 });
    case 'posterize':
      return one('posterize', { levels: clamp(a.levels ?? 4, 2, 255) });
    case 'threshold':
      return one('threshold', { level: clamp(a.level ?? 128, 1, 255) });
    case 'gradient map': {
      const reverse = a.reverse === true;
      if (a.gradientType === 'noise') {
        return one('gradient-map', {
          ...noiseGradientValues(noiseGradientFromPsd(a)),
          reverse,
        });
      }
      const stops = [...(a.colorStops ?? [])]
        .sort((x, y) => x.location - y.location)
        .map((stop) => ({
          at: round(clamp(stop.location, 0, 1) * 100, 2),
          color: colorFromPsd(stop.color),
        }));
      return one('gradient-map', {
        from: stops[0]?.color ?? '#000000',
        to: stops.at(-1)?.color ?? '#ffffff',
        // Every stop where they aren't just the two ends: one past 0% holds
        // its color to there, as Photoshop draws it.
        stops:
          stops.length > 2 ||
          stops[0]?.at > 0 ||
          (stops.at(-1)?.at ?? 100) < 100
            ? stops
            : [],
        reverse,
      });
    }
    case 'selective color': {
      const values: FormValues = { method: a.mode ?? 'relative' };
      for (const key of [
        ...HUE_RANGES,
        'whites',
        'neutrals',
        'blacks',
      ] as const) {
        const inks = a[key] as Cmyk | undefined;
        if (!inks || typeof inks !== 'object') continue;
        values[`${key}Cyan`] = clamp(inks.c, -100, 100);
        values[`${key}Magenta`] = clamp(inks.m, -100, 100);
        values[`${key}Yellow`] = clamp(inks.y, -100, 100);
        values[`${key}Black`] = clamp(inks.k, -100, 100);
      }
      return one('selective-color', values);
    }
    default:
      skip('adjustment layers of kinds this app doesn’t have');
      return null;
  }
}

/* Back to the file */

const num = (values: FormValues, key: string, fallback = 0) =>
  typeof values[key] === 'number' ? (values[key] as number) : fallback;

type HueEdge = 'From' | 'Full' | 'Fades' | 'To';

/** A hue (degrees) and saturation (0–100) at full brightness as RGB. */
function hsbColor(hue: number, saturation: number) {
  const n = Number.parseInt(hueColor(hue).slice(1), 16);
  const s = clamp(saturation, 0, 100) / 100;
  const mix = (c: number) => Math.round(255 - s * (255 - c));
  return { r: mix((n >> 16) & 255), g: mix((n >> 8) & 255), b: mix(n & 255) };
}

/** The levels of a channel (`red` …), or with none of all of them. */
function levelsOf(v: FormValues, channel: string): Levels {
  const own = (end: string, fallback: number) =>
    num(
      v,
      channel + (channel ? end : end[0].toLowerCase() + end.slice(1)),
      fallback,
    );
  return {
    shadowInput: Math.round(own('Black', 0)),
    highlightInput: Math.round(own('White', 255)),
    shadowOutput: Math.round(own('OutputBlack', 0)),
    highlightOutput: Math.round(own('OutputWhite', 255)),
    midtoneInput: round(own('Gamma', 1), 2),
  };
}

/**
 * One channel's curve as the file's points, which Photoshop bends freely:
 * the same where that is the curve here, else with as many more as bring
 * it within a level. `before`: what comes to it, at every level.
 */
function filePoints(
  points: readonly number[] = [0, 0, 1, 1],
  free: boolean,
  before: ArrayLike<number> | null,
): CurvePoints {
  const at = points
    .filter((_, i) => i % 2 === 0)
    .map((x) => Math.round(x * 255))
    .filter((v, i, all) => i === 0 || v > all[i - 1]);
  const own = curveFunction(points, free);
  const table = Array.from(
    { length: 256 },
    (_, v) => own(before ? before[v] : v / 255) * 255,
  );
  const kept =
    free && !before
      ? [...points]
      : pointsOf(table, true, before ? undefined : at);
  return Array.from({ length: kept.length / 2 }, (_, i) => ({
    input: Math.round(kept[i * 2] * 255),
    output: Math.round(kept[i * 2 + 1] * 255),
  }));
}

/**
 * One adjustment layer here (`layer:<kind>` and its values) as a Photoshop
 * adjustment layer that does the same, the inverse of `adjustmentFromPsd`;
 * null for one the file can't say as an adjustment (it then goes in as
 * its pixels).
 */
export function adjustmentToPsd(
  toolId: string,
  values: FormValues,
): PsdAdjustment | null {
  const v = values;
  switch (toolId) {
    case 'layer:levels': {
      if (v.auto !== false) return null;
      return {
        type: 'levels',
        channels: ['', ...LEVELS_CHANNELS].map((channel) =>
          levelsOf(v, channel),
        ),
      };
    }
    case 'layer:brightness-contrast': {
      const [brightness, contrast] = [num(v, 'brightness'), num(v, 'contrast')];
      const useLegacy = v.legacy === true;
      // Past what Photoshop's sliders reach.
      if (useLegacy ? Math.abs(brightness) > 100 : contrast < -50) return null;
      return {
        type: 'brightness/contrast',
        brightness: Math.round(brightness),
        contrast: Math.round(contrast),
        useLegacy,
      };
    }
    case 'layer:curve': {
      const curve = v.curve as Curve | undefined;
      // A file's curve has no strength of its own for its colors.
      if (!curve || Number(v.refine ?? 100) < 100) return null;
      const free = v.free === true;
      // Lightroom's four ranges have no place in the file: they come before
      // each color's own curve, which takes them in.
      const ranges: ParametricCurve = {
        shadows: num(v, 'shadows'),
        darks: num(v, 'darks'),
        lights: num(v, 'lights'),
        highlights: num(v, 'highlights'),
        splits: [
          num(v, 'splitShadows', 25),
          num(v, 'splitMidtones', 50),
          num(v, 'splitHighlights', 75),
        ],
      };
      const before = isFlatParametric(ranges)
        ? null
        : parametricSamples(ranges, 256);
      return {
        type: 'curves',
        channels: (['rgb', 'red', 'green', 'blue'] as const).map((channel) =>
          filePoints(curve[channel], free, channel === 'rgb' ? null : before),
        ),
      };
    }
    case 'layer:exposure':
      return {
        type: 'exposure',
        exposure: num(v, 'exposure'),
        offset: num(v, 'offset'),
        gamma: num(v, 'gamma', 1),
      };
    case 'layer:adjust': {
      const set = Object.entries(v).filter(
        ([key, value]) =>
          typeof value === 'number' &&
          value !== 0 &&
          !['opacity', 'profileAmount'].includes(key) &&
          !key.startsWith('mask') &&
          !key.startsWith('style'),
      );
      const keys = set.map(([key]) => key);
      if ((v.profile ?? 'standard') !== 'standard') return null;
      if (keys.every((key) => key === 'brightness' || key === 'contrast')) {
        const contrast = num(v, 'contrast');
        return {
          type: 'brightness/contrast',
          brightness: Math.round((num(v, 'brightness') * 150) / 100),
          contrast: Math.round(contrast < 0 ? contrast / 2 : contrast),
        };
      }
      if (keys.every((key) => key === 'vibrance' || key === 'saturation')) {
        return {
          type: 'vibrance',
          vibrance: num(v, 'vibrance'),
          saturation: num(v, 'saturation'),
        };
      }
      return null;
    }
    case 'layer:hue': {
      const lightness = Math.round(num(v, 'lightness'));
      return v.mode === 'colorize'
        ? {
            type: 'hue/saturation',
            colorize: true,
            colorization: {
              hue: Math.round(num(v, 'color', 30)),
              saturation: Math.round(num(v, 'strength', 45)),
              lightness,
            },
          }
        : {
            type: 'hue/saturation',
            master: {
              hue: Math.round(num(v, 'shift')),
              // As many times as strong: Photoshop's says what is left out.
              saturation: Math.round(
                num(v, 'saturation') > 0
                  ? 100 - 100 / (1 + num(v, 'saturation') / 100)
                  : num(v, 'saturation'),
              ),
              lightness,
            },
          };
    }
    case 'layer:hue-saturation': {
      const adjustment: PsdAdjustment = {
        type: 'hue/saturation',
        master: {
          hue: Math.round(num(v, 'hue')),
          saturation: Math.round(num(v, 'saturation')),
          lightness: Math.round(num(v, 'lightness')),
        },
      };
      const { props } = layerSpecs['hue-saturation'];
      for (const key of HUE_RANGES) {
        const own = (end: 'Hue' | 'Saturation' | 'Lightness' | HueEdge) =>
          Math.round(num(v, key + end, props[`${key}${end}`].default));
        adjustment[key] = {
          a: own('From'),
          b: own('Full'),
          c: own('Fades'),
          d: own('To'),
          hue: own('Hue'),
          saturation: own('Saturation'),
          lightness: own('Lightness'),
        };
      }
      return adjustment;
    }
    case 'layer:color-balance': {
      const range = (name: string): Balance => ({
        cyanRed: num(v, `${name}Red`),
        magentaGreen: num(v, `${name}Green`),
        yellowBlue: num(v, `${name}Blue`),
      });
      return {
        type: 'color balance',
        shadows: range('shadows'),
        midtones: range('midtones'),
        highlights: range('highlights'),
        preserveLuminosity: v.preserveLuminosity !== false,
      };
    }
    case 'layer:black-white': {
      const adjustment: PsdAdjustment = { type: 'black & white' };
      const weights = adjustment as Record<string, unknown>;
      for (const key of HUE_RANGES) weights[key] = num(v, key);
      if (v.tint === true) {
        adjustment.useTint = true;
        adjustment.tintColor = hsbColor(
          num(v, 'tintHue', 35),
          num(v, 'tintSaturation', 25),
        );
      }
      return adjustment;
    }
    case 'layer:photo-filter': {
      const color =
        v.filter === 'custom'
          ? String(v.color ?? '#ec8a00')
          : (PHOTO_FILTERS as Record<string, string>)[String(v.filter)];
      if (!color) return null;
      const n = Number.parseInt(color.slice(1), 16);
      return {
        type: 'photo filter',
        color: { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 },
        density: num(v, 'density', 25),
        preserveLuminosity: v.preserveLuminosity !== false,
      };
    }
    case 'layer:channel-mixer': {
      if (v.linear === true) return null;
      const row = (output: string): Mix => ({
        red: num(v, `${output}Red`, output === 'red' ? 100 : 0),
        green: num(v, `${output}Green`, output === 'green' ? 100 : 0),
        blue: num(v, `${output}Blue`, output === 'blue' ? 100 : 0),
        constant: num(v, `${output}Constant`),
      });
      return v.monochrome === true
        ? { type: 'channel mixer', monochrome: true, gray: row('red') }
        : {
            type: 'channel mixer',
            monochrome: false,
            red: row('red'),
            green: row('green'),
            blue: row('blue'),
          };
    }
    case 'layer:filter':
      return v.look === 'invert' && num(v, 'amount', 100) === 100
        ? { type: 'invert' }
        : null;
    case 'layer:posterize':
      return { type: 'posterize', levels: num(v, 'levels', 4) };
    case 'layer:threshold':
      return { type: 'threshold', level: num(v, 'level', 128) };
    case 'layer:gradient-map': {
      if (v.gradientType === 'noise') return null;
      const stops = Array.isArray(v.stops)
        ? (v.stops as { at: number; color: string }[])
        : [];
      const all = [
        { at: 0, color: String(v.from ?? '#000000') },
        ...stops,
        { at: 100, color: String(v.to ?? '#ffffff') },
      ].sort((a, b) => a.at - b.at);
      return {
        type: 'gradient map',
        gradientType: 'solid',
        reverse: v.reverse === true,
        colorStops: all.map((stop) => {
          const n = Number.parseInt(stop.color.slice(1, 7), 16);
          return {
            color: { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 },
            location: stop.at / 100,
            midpoint: 0.5,
          };
        }),
      };
    }
    case 'layer:selective-color': {
      const adjustment: PsdAdjustment = {
        type: 'selective color',
        mode: v.method === 'absolute' ? 'absolute' : 'relative',
      };
      const inks = adjustment as Record<string, unknown>;
      for (const key of [...HUE_RANGES, 'whites', 'neutrals', 'blacks']) {
        inks[key] = {
          c: num(v, `${key}Cyan`),
          m: num(v, `${key}Magenta`),
          y: num(v, `${key}Yellow`),
          k: num(v, `${key}Black`),
        };
      }
      return adjustment;
    }
    default:
      return null;
  }
}
