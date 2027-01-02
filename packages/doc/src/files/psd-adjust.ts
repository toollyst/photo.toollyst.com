import {
  curveFunction,
  type FormValues,
  hsbOf,
  MAX_CURVE_POINTS,
  noiseGradientValues,
  PHOTO_FILTERS,
} from '@photo/engine';

import { colorFromPsd, type PsdColor } from './psd';
import { noiseGradientFromPsd, type PsdNoise } from './psd-style';

/*
 * A Photoshop adjustment layer as the adjustment layers here that do the
 * same (pure): Levels, Curves, Exposure, Brightness/Contrast, Vibrance,
 * Hue/Saturation, Color Balance, Black & White, Photo Filter, Channel
 * Mixer, Color Lookup (a .cube), Invert, Posterize, Threshold, Gradient
 * Map and Selective Color. Most are one layer with the same numbers; a few
 * take two, in the order they apply: Levels set per channel are a curve
 * (the channels) before Levels (the composite), and Hue/Saturation's single
 * colors are Point Color layers before the master Hue/Saturation.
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

const leavesAlone = (levels: Levels) =>
  levels.shadowInput === 0 &&
  levels.highlightInput === 255 &&
  levels.shadowOutput === 0 &&
  levels.highlightOutput === 255 &&
  levels.midtoneInput === 1;

/**
 * Levels as a curve's points (0–1, flat): from the input black to the
 * input white, evenly, at most the points a curve keeps; the curve stays
 * level outside them, as Levels does.
 */
export function levelsCurve(levels: Levels): number[] {
  const from = clamp(levels.shadowInput, 0, 254) / 255;
  const to = clamp(levels.highlightInput, levels.shadowInput + 1, 255) / 255;
  const gamma = clamp(levels.midtoneInput || 1, 0.1, 9.99);
  const low = clamp(levels.shadowOutput, 0, 255) / 255;
  const high = clamp(levels.highlightOutput, 0, 255) / 255;
  const count = clamp(Math.floor((to - from) / 0.04) + 1, 2, 16);
  const points: number[] = [];
  for (let k = 0; k < count; k++) {
    const t = k / (count - 1);
    points.push(
      round(from + (to - from) * t, 4),
      round(low + (high - low) * t ** (1 / gamma), 4),
    );
  }
  return points;
}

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
 * A curve drawn with the pencil (256 levels) as points: its ends, then the
 * place the curve through the points is furthest off, until it is within a
 * level everywhere or a curve has all it keeps.
 */
function drawnPoints(table: number[]): number[] {
  const at = [0, 255];
  for (;;) {
    const points = at.flatMap((v) => [
      round(v / 255, 4),
      round(clamp(table[v], 0, 255) / 255, 4),
    ]);
    if (at.length >= MAX_CURVE_POINTS) return points;
    const through = curveFunction(points);
    let [worst, off] = [-1, 1];
    for (let v = 1; v < 255; v++) {
      const away = Math.abs(through(v / 255) * 255 - table[v]);
      // Closer to another point than a curve keeps two apart.
      if (away > off && at.every((kept) => Math.abs(kept - v) > 5)) {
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
    ? drawnPoints(drawn)
    : curvePoints(adjustment.channels?.[k]);
};

function levelsFrom(adjustment: PsdAdjustment): AdjustmentLayer[] {
  const [master, ...channels] = [0, 1, 2, 3].map((k) => {
    const own = adjustment.channels?.[k];
    return isLevels(own) ? own : NO_LEVELS;
  });
  const made: AdjustmentLayer[] = [];
  if (!channels.every(leavesAlone)) {
    const [red, green, blue] = channels.map((channel) =>
      leavesAlone(channel) ? [0, 0, 1, 1] : levelsCurve(channel),
    );
    made.push({
      toolId: 'layer:curve',
      values: { curve: { rgb: [0, 0, 1, 1], red, green, blue } },
    });
  }
  if (!leavesAlone(master) || !made.length) {
    made.push({
      toolId: 'layer:levels',
      values: {
        auto: false,
        black: clamp(master.shadowInput, 0, 250),
        white: clamp(master.highlightInput, 5, 255),
        gamma: round(clamp(master.midtoneInput || 1, 0.1, 9.99), 2),
        outputBlack: clamp(master.shadowOutput, 0, 255),
        outputWhite: clamp(master.highlightOutput, 0, 255),
      },
    });
  }
  return made;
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
  const made: AdjustmentLayer[] = [];
  // Each single color: a Point Color about the middle of its range, as
  // wide as Photoshop's (its preset ranges are 90° with the falloff).
  for (const key of HUE_RANGES) {
    const range = adjustment[key] as HueRange | undefined;
    if (!range || (!range.hue && !range.saturation && !range.lightness)) {
      continue;
    }
    const width = (((range.d - range.a) % 360) + 360) % 360 || 90;
    const middle = range.b + ((((range.c - range.b) % 360) + 360) % 360) / 2;
    made.push({
      toolId: 'layer:point-color',
      values: {
        color: hueColor(middle),
        hue: clamp(range.hue, -180, 180),
        saturation: clamp(range.saturation, -100, 100),
        lightness: clamp(range.lightness, -100, 100),
        range: round(clamp((width / 90) * 50, 0, 100)),
      },
    });
  }
  const master = adjustment.master;
  if (adjustment.colorize) {
    const { hue, saturation, lightness } = adjustment.colorization ?? {
      hue: 0,
      saturation: 25,
      lightness: 0,
    };
    made.push({
      toolId: 'layer:hue',
      values: {
        mode: 'colorize',
        color: clamp(hue, 0, 360),
        strength: clamp(saturation, 0, 100),
        lightness: clamp(lightness, -100, 100),
      },
    });
  } else if (
    master &&
    (master.hue || master.saturation || master.lightness || !made.length)
  ) {
    made.push({
      toolId: 'layer:hue',
      values: {
        mode: 'shift',
        shift: clamp(master.hue, -180, 180),
        saturation: clamp(master.saturation, -100, 100),
        lightness: clamp(master.lightness, -100, 100),
      },
    });
  }
  return made;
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
      // Photoshop's −150–150 and −50–100 onto −100–100.
      return one('adjust', {
        brightness: round(clamp(((a.brightness ?? 0) * 100) / 150, -100, 100)),
        contrast: round(
          clamp((a.contrast ?? 0) * ((a.contrast ?? 0) < 0 ? 2 : 1), -100, 100),
        ),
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

/** A hue (degrees) and saturation (0–100) at full brightness as RGB. */
function hsbColor(hue: number, saturation: number) {
  const n = Number.parseInt(hueColor(hue).slice(1), 16);
  const s = clamp(saturation, 0, 100) / 100;
  const mix = (c: number) => Math.round(255 - s * (255 - c));
  return { r: mix((n >> 16) & 255), g: mix((n >> 8) & 255), b: mix(n & 255) };
}

const levelsOf = (
  black: number,
  white: number,
  gamma: number,
  low: number,
  high: number,
): Levels => ({
  shadowInput: Math.round(black),
  highlightInput: Math.round(white),
  shadowOutput: Math.round(low),
  highlightOutput: Math.round(high),
  midtoneInput: round(gamma, 2),
});

const filePoints = (points: unknown): CurvePoints => {
  const flat = Array.isArray(points) ? (points as number[]) : [0, 0, 1, 1];
  const out: CurvePoints = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    out.push({
      input: Math.round(flat[i] * 255),
      output: Math.round(flat[i + 1] * 255),
    });
  }
  return out;
};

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
      const plain = levelsOf(0, 255, 1, 0, 255);
      return {
        type: 'levels',
        channels: [
          levelsOf(
            num(v, 'black'),
            num(v, 'white', 255),
            num(v, 'gamma', 1),
            num(v, 'outputBlack'),
            num(v, 'outputWhite', 255),
          ),
          plain,
          plain,
          plain,
        ],
      };
    }
    case 'layer:curve': {
      // Lightroom's parametric sliders have no place in the file.
      const parametric = ['highlights', 'lights', 'darks', 'shadows'].some(
        (key) => num(v, key) !== 0,
      );
      const curve = v.curve as Record<string, unknown> | undefined;
      // Nor has a file's curve a strength of its own for its colors.
      const refined = Number(v.refine ?? 100) < 100;
      if (parametric || refined || !curve) return null;
      return {
        type: 'curves',
        channels: [curve.rgb, curve.red, curve.green, curve.blue].map(
          filePoints,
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
              saturation: Math.round(num(v, 'saturation')),
              lightness,
            },
          };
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
