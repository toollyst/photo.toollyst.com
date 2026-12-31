import type { Affine } from '../../core/place/affine';
import { numbersOf } from './geometry';
import { parseColor } from './style';
import type { XmlElement } from './xml';

/*
 * An SVG filter read as what layers can do with it: a Gaussian blur of
 * what is drawn, shadows (drop or inner), as drawing programs write
 * them: `feDropShadow`, the classic blur-and-offset of `SourceAlpha`, or a
 * Figma-style chain per effect (offset, blur, a color matrix's color and
 * opacity, an `arithmetic` composite for an inner one), and color changes
 * (CSS's grayscale, sepia, saturate, hue-rotate, invert, brightness and
 * contrast, and color matrices worked in sRGB) as one matrix of the
 * channels; with transfer functions (`feComponentTransfer`) among them, as
 * steps a color table bakes. A shadow's spread (`feMorphology`) and a fill
 * of one color (a flood kept inside what is drawn) come too. Lengths come
 * out in the drawing's pixels. Pure.
 */

/** A shadow: offset and blur (its standard deviation) in the drawing's pixels. */
export type SvgShadow = {
  inner: boolean;
  dx: number;
  dy: number;
  blur: number;
  color: string;
  /** 0–1. */
  opacity: number;
  /** How far it grows (a drop) or shrinks (an inner one) before the blur, in pixels. */
  spread?: number;
};

/**
 * A change of colors in sRGB, as Channel mixer makes it: red, green and
 * blue out, each a row of red, green and blue in and a constant (0–1 of
 * full), twelve numbers.
 */
export type ColorMatrix = readonly number[];

/** Colors as they are. */
const SAME_COLORS: ColorMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** `first`, then `then`: one matrix. */
export function thenColors(first: ColorMatrix, then: ColorMatrix): ColorMatrix {
  const made: number[] = [];
  for (let row = 0; row < 3; row++) {
    const [r, g, b, k] = then.slice(row * 4, row * 4 + 4);
    for (let col = 0; col < 4; col++) {
      made.push(
        r * first[col] +
          g * first[4 + col] +
          b * first[8 + col] +
          (col === 3 ? k : 0),
      );
    }
  }
  return made;
}

/**
 * One channel's transfer function (`feFuncR`, `feFuncG`, `feFuncB`), as
 * SVG defines it on 0–1.
 */
export type TransferFunction =
  | { type: 'identity' }
  | { type: 'table' | 'discrete'; values: number[] }
  | { type: 'linear'; slope: number; intercept: number }
  | { type: 'gamma'; amplitude: number; exponent: number; offset: number };

/** A change of colors in a chain: a matrix, or each channel's function; in linear light or sRGB. */
export type ColorStep =
  | { matrix: ColorMatrix; linear: boolean }
  | {
      transfer: readonly [TransferFunction, TransferFunction, TransferFunction];
      linear: boolean;
    };

/**
 * What a filter does that layers can: a blur (standard deviation, in
 * pixels), shadows, a change of colors, a fill of one color and an
 * opacity (0–1).
 */
export type SvgFilter = {
  blur?: number;
  shadows: SvgShadow[];
  colors?: ColorMatrix;
  /** The colors are changed in linear light (SVG's default), not in sRGB. */
  linearColors?: boolean;
  /** A change of colors with transfer functions in it, step by step (in place of `colors`). */
  recolor?: ColorStep[];
  /** What is drawn painted one color, as a color overlay. */
  overlay?: { color: string; opacity: number };
  opacity?: number;
  /**
   * The whole filter, for an SVG filter layer, where it does more than
   * the rest can say (lighting, turbulence, displacement …): its markup,
   * the drawing's units in one of its user units, and its user space at
   * the drawing's top left. The rest is then empty.
   */
  svg?: { markup: string; unit: number; originX: number; originY: number };
};

/** A filter as read: what came in, and whether it had more (lighting, turbulence …). */
export type ReadFilter = { filter: SvgFilter | null; more: boolean };

/** Primitives that only pass things on, or set a color, here. */
const PLUMBING = new Set([
  'feMerge',
  'feMergeNode',
  'feBlend',
  'feComposite',
  'feFlood',
  'feColorMatrix',
  'feOffset',
  'feGaussianBlur',
  'feDropShadow',
  'feMorphology',
  'feComponentTransfer',
  'feFuncR',
  'feFuncG',
  'feFuncB',
  'feFuncA',
]);

const number = (value: string | undefined, fallback = 0) => {
  const n = Number.parseFloat(value ?? '');
  return Number.isFinite(n) ? n : fallback;
};

/** A filter primitive's color and opacity from a flood (its attributes or style). */
function floodOf(
  element: XmlElement,
  style: Record<string, string>,
): { color: string; opacity: number } {
  const color = parseColor(
    style['flood-color'] ?? element.attrs['flood-color'] ?? 'black',
  ) ?? { hex: '#000000', alpha: 1 };
  const opacity = number(
    style['flood-opacity'] ?? element.attrs['flood-opacity'],
    1,
  );
  return { color: color.hex, opacity: color.alpha * opacity };
}

/** A color matrix that paints one color (its last column) at a share of the alpha. */
function matrixColor(
  element: XmlElement,
): { color: string; opacity: number } | null {
  if ((element.attrs.type ?? 'matrix') !== 'matrix') return null;
  const v = numbersOf(element.attrs.values ?? '');
  if (v.length !== 20) return null;
  // Its color from the constants, none taken from the source's colors.
  const fromSource = [0, 1, 2, 5, 6, 7, 10, 11, 12].some((i) => v[i] !== 0);
  if (fromSource) return null;
  const channel = (i: number) =>
    Math.round(Math.max(0, Math.min(1, v[i])) * 255)
      .toString(16)
      .padStart(2, '0');
  return {
    color: `#${channel(4)}${channel(9)}${channel(14)}`,
    opacity: Math.max(0, Math.min(1, v[18])),
  };
}

/** Saturation by `s` (0 gray, 1 as it is), as CSS and SVG define it. */
const saturation = (s: number): ColorMatrix => [
  0.213 + 0.787 * s,
  0.715 - 0.715 * s,
  0.072 - 0.072 * s,
  0,
  0.213 - 0.213 * s,
  0.715 + 0.285 * s,
  0.072 - 0.072 * s,
  0,
  0.213 - 0.213 * s,
  0.715 - 0.715 * s,
  0.072 + 0.928 * s,
  0,
];

/** Hues turned by `degrees`, as CSS and SVG define it. */
function hueTurn(degrees: number): ColorMatrix {
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  return [
    0.213 + c * 0.787 - s * 0.213,
    0.715 - c * 0.715 - s * 0.715,
    0.072 - c * 0.072 + s * 0.928,
    0,
    0.213 - c * 0.213 + s * 0.143,
    0.715 + c * 0.285 + s * 0.14,
    0.072 - c * 0.072 - s * 0.283,
    0,
    0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 + s * 0.715,
    0.072 + c * 0.928 + s * 0.072,
    0,
  ];
}

/** Each channel times `slope`, plus `intercept`. */
const linear = (slope: number, intercept: number): ColorMatrix => [
  slope,
  0,
  0,
  intercept,
  0,
  slope,
  0,
  intercept,
  0,
  0,
  slope,
  intercept,
];

/** Gray by `a` (0–1), as CSS's grayscale(). */
function grayscale(a: number): ColorMatrix {
  const b = 1 - a;
  return [
    0.2126 + 0.7874 * b,
    0.7152 - 0.7152 * b,
    0.0722 - 0.0722 * b,
    0,
    0.2126 - 0.2126 * b,
    0.7152 + 0.2848 * b,
    0.0722 - 0.0722 * b,
    0,
    0.2126 - 0.2126 * b,
    0.7152 - 0.7152 * b,
    0.0722 + 0.9278 * b,
    0,
  ];
}

/** Sepia by `a` (0–1), as CSS's sepia(). */
function sepia(a: number): ColorMatrix {
  const b = 1 - a;
  return [
    0.393 + 0.607 * b,
    0.769 - 0.769 * b,
    0.189 - 0.189 * b,
    0,
    0.349 - 0.349 * b,
    0.686 + 0.314 * b,
    0.168 - 0.168 * b,
    0,
    0.272 - 0.272 * b,
    0.534 - 0.534 * b,
    0.131 + 0.869 * b,
    0,
  ];
}

/**
 * An `feColorMatrix` as a change of colors, null when it reaches into
 * alpha or makes alpha from color (luminanceToAlpha), which a layer's
 * colors can't say.
 */
function colorMatrixOf(element: XmlElement): ColorMatrix | null {
  const type = element.attrs.type ?? 'matrix';
  const v = numbersOf(element.attrs.values ?? '');
  if (type === 'saturate') return saturation(v[0] ?? 1);
  if (type === 'hueRotate') return hueTurn(v[0] ?? 0);
  if (type !== 'matrix') return null;
  if (!v.length) return SAME_COLORS;
  if (v.length !== 20) return null;
  // Alpha in and out as it is.
  const alpha = [v[3], v[8], v[13], v[15], v[16], v[17], v[18], v[19]];
  if (alpha.join() !== '0,0,0,0,0,0,1,0') return null;
  return [0, 5, 10].flatMap((row) => [
    v[row],
    v[row + 1],
    v[row + 2],
    v[row + 4],
  ]);
}

/** A `feFuncX` as its function; identity when there is none or it says nothing it can be read as. */
function transferOf(element: XmlElement | undefined): TransferFunction | null {
  if (!element) return { type: 'identity' };
  const type = element.attrs.type ?? 'identity';
  if (type === 'identity') return { type };
  if (type === 'table' || type === 'discrete') {
    const values = numbersOf(element.attrs.tableValues ?? '');
    return values.length ? { type, values } : { type: 'identity' };
  }
  if (type === 'linear') {
    return {
      type,
      slope: number(element.attrs.slope, 1),
      intercept: number(element.attrs.intercept),
    };
  }
  if (type === 'gamma') {
    return {
      type,
      amplitude: number(element.attrs.amplitude, 1),
      exponent: number(element.attrs.exponent, 1),
      offset: number(element.attrs.offset),
    };
  }
  return null;
}

/**
 * An `feComponentTransfer`'s functions for red, green and blue; null when
 * it changes alpha, which a layer's colors can't say.
 */
function transfersOf(
  element: XmlElement,
): [TransferFunction, TransferFunction, TransferFunction] | null {
  const funcs = element.children.filter(
    (child): child is XmlElement => typeof child !== 'string',
  );
  const named = (name: string) => funcs.find((each) => each.name === name);
  const alpha = transferOf(named('feFuncA'));
  if (alpha?.type !== 'identity') return null;
  const made = ['feFuncR', 'feFuncG', 'feFuncB'].map((name) =>
    transferOf(named(name)),
  );
  return made.every((each) => each !== null)
    ? (made as [TransferFunction, TransferFunction, TransferFunction])
    : null;
}

/** A transfer function's value at `c` (0–1), as SVG computes it. */
export function transferAt(fn: TransferFunction, c: number): number {
  switch (fn.type) {
    case 'identity':
      return c;
    case 'linear':
      return fn.slope * c + fn.intercept;
    case 'gamma':
      return fn.amplitude * Math.max(0, c) ** fn.exponent + fn.offset;
    case 'table': {
      const n = fn.values.length - 1;
      if (n < 1) return fn.values[0] ?? c;
      const k = Math.min(n - 1, Math.max(0, Math.floor(c * n)));
      const v = fn.values;
      return v[k] + (c * n - k) * (v[k + 1] - v[k]);
    }
    case 'discrete': {
      const n = fn.values.length;
      return fn.values[Math.min(n - 1, Math.max(0, Math.floor(c * n)))];
    }
  }
}

const srgbOf = (value: number) =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
const linearOf = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const clamped = (value: number) => Math.min(1, Math.max(0, value));

/**
 * A chain's change of colors as one function on sRGB (0–1), each step in
 * its own space, clamped between steps as a filter's results are.
 */
export function recolorFunction(
  steps: readonly ColorStep[],
): (r: number, g: number, b: number) => [number, number, number] {
  return (r, g, b) => {
    let rgb = [r, g, b];
    for (const step of steps) {
      const into = step.linear ? rgb.map(linearOf) : rgb;
      const made =
        'matrix' in step
          ? [0, 1, 2].map(
              (row) =>
                step.matrix[row * 4] * into[0] +
                step.matrix[row * 4 + 1] * into[1] +
                step.matrix[row * 4 + 2] * into[2] +
                step.matrix[row * 4 + 3],
            )
          : into.map((c, channel) => transferAt(step.transfer[channel], c));
      const kept = made.map(clamped);
      rgb = step.linear ? kept.map(srgbOf) : kept;
    }
    return [rgb[0], rgb[1], rgb[2]];
  };
}

/** A transfer function as an `feFuncX`'s attributes. */
function transferAttributes(fn: TransferFunction): string {
  switch (fn.type) {
    case 'identity':
      return 'type="identity"';
    case 'linear':
      return `type="linear" slope="${fn.slope}" intercept="${fn.intercept}"`;
    case 'gamma':
      return `type="gamma" amplitude="${fn.amplitude}" exponent="${fn.exponent}" offset="${fn.offset}"`;
    default:
      return `type="${fn.type}" tableValues="${fn.values.join(' ')}"`;
  }
}

/**
 * A chain's change of colors (`recolorFunction`) as an SVG filter's
 * markup, each step in its own space, for an SVG filter layer: worked out
 * pixel by pixel, never through a table (a discrete step stays crisp, a
 * gamma exact; the user's decision, 2026-10-23).
 */
export function recolorMarkup(steps: readonly ColorStep[]): string {
  const primitives = steps.map((step) => {
    const space = `color-interpolation-filters="${step.linear ? 'linearRGB' : 'sRGB'}"`;
    if ('matrix' in step) {
      const m = step.matrix;
      const rows = [0, 1, 2].map(
        (row) =>
          `${m[row * 4]} ${m[row * 4 + 1]} ${m[row * 4 + 2]} 0 ${m[row * 4 + 3]}`,
      );
      return `  <feColorMatrix type="matrix" ${space} values="${rows.join('  ')}  0 0 0 1 0"/>`;
    }
    const funcs = (['R', 'G', 'B'] as const).map(
      (channel, c) =>
        `    <feFunc${channel} ${transferAttributes(step.transfer[c])}/>`,
    );
    return `  <feComponentTransfer ${space}>\n${funcs.join('\n')}\n  </feComponentTransfer>`;
  });
  return `<filter>\n${primitives.join('\n')}\n</filter>`;
}

/**
 * A filter that only changes colors (color matrices and transfer
 * functions one after another from what is drawn), with a blur after them
 * or none: that change, or null. Matrices alone in one space (sRGB or
 * linear light) become one; otherwise the steps as they are.
 */
function colorsOnly(
  primitives: XmlElement[],
  srgb: (element: XmlElement) => boolean,
  deviation: (element: XmlElement) => number,
): {
  colors?: ColorMatrix;
  recolor?: ColorStep[];
  blur: number;
  linear: boolean;
} | null {
  const steps: ColorStep[] = [];
  let blur = 0;
  let last: string | undefined;
  for (const [index, each] of primitives.entries()) {
    const from = each.attrs.in;
    const chained =
      from === undefined ||
      (index === 0 ? from === 'SourceGraphic' : from === last);
    if (!chained) return null;
    if (each.name === 'feColorMatrix' && !blur) {
      const matrix = colorMatrixOf(each);
      if (!matrix) return null;
      steps.push({ matrix, linear: !srgb(each) });
    } else if (each.name === 'feComponentTransfer' && !blur) {
      const transfer = transfersOf(each);
      if (!transfer) return null;
      steps.push({ transfer, linear: !srgb(each) });
    } else if (each.name === 'feGaussianBlur' && !blur) {
      blur = deviation(each);
      if (!(blur > 0)) return null;
    } else return null;
    last = each.attrs.result;
  }
  if (!steps.length) return null;
  // One mixer works in one space: else the steps as a color table.
  const linear = steps[0].linear;
  if (steps.some((step) => 'transfer' in step || step.linear !== linear)) {
    return { recolor: steps, blur, linear: false };
  }
  const colors = steps.reduce(
    (made, step) => ('matrix' in step ? thenColors(made, step.matrix) : made),
    SAME_COLORS,
  );
  return { colors, blur, linear };
}

/**
 * A fill of one color: a flood kept inside what is drawn (`feComposite`
 * `in` with `SourceAlpha` or `SourceGraphic`), nothing more. Null otherwise.
 */
function fillOnly(
  primitives: XmlElement[],
  styleOf: (element: XmlElement) => Record<string, string>,
): { color: string; opacity: number } | null {
  const [flood, composite] = primitives;
  if (primitives.length !== 2 || flood.name !== 'feFlood') return null;
  if (composite.name !== 'feComposite') return null;
  if ((composite.attrs.operator ?? 'over') !== 'in') return null;
  const source = composite.attrs.in2;
  if (source !== 'SourceAlpha' && source !== 'SourceGraphic') return null;
  const from = composite.attrs.in;
  if (from !== undefined && from !== flood.attrs.result) return null;
  return floodOf(flood, styleOf(flood));
}

/**
 * A `<filter>`'s blur and shadows, through `matrix` (the user space of
 * what it filters). `styleOf` reads a primitive's own style (flood-color).
 */
export function readFilter(
  target: XmlElement,
  matrix: Affine,
  styleOf: (element: XmlElement) => Record<string, string>,
): ReadFilter {
  const primitives = target.children.filter(
    (child): child is XmlElement => typeof child !== 'string',
  );
  const scale = Math.sqrt(
    Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]),
  );
  const along = (dx: number, dy: number) => ({
    dx: matrix[0] * dx + matrix[2] * dy,
    dy: matrix[1] * dx + matrix[3] * dy,
  });
  const more = primitives.some((each) => !PLUMBING.has(each.name));
  const deviation = (element: XmlElement) =>
    numbersOf(element.attrs.stdDeviation ?? '0')[0] ?? 0;
  /** Whether a primitive works in sRGB (SVG's default is linear light). */
  const srgb = (element: XmlElement) =>
    (styleOf(element)['color-interpolation-filters'] ??
      element.attrs['color-interpolation-filters'] ??
      styleOf(target)['color-interpolation-filters'] ??
      target.attrs['color-interpolation-filters']) === 'sRGB';
  // Colors changed, and blurred after or not.
  const changed = colorsOnly(primitives, srgb, deviation);
  if (changed) {
    const blur = changed.blur * scale;
    return {
      filter: {
        shadows: [],
        ...(changed.colors ? { colors: changed.colors } : {}),
        ...(changed.recolor ? { recolor: changed.recolor } : {}),
        ...(changed.linear ? { linearColors: true } : {}),
        ...(blur > 0 ? { blur } : {}),
      },
      more: false,
    };
  }
  // Painted one color.
  const fill = fillOnly(primitives, styleOf);
  if (fill) return { filter: { shadows: [], overlay: fill }, more: false };
  // A lone blur of what is drawn.
  if (
    primitives.length === 1 &&
    primitives[0].name === 'feGaussianBlur' &&
    (primitives[0].attrs.in ?? 'SourceGraphic') === 'SourceGraphic'
  ) {
    const blur = deviation(primitives[0]) * scale;
    return { filter: blur > 0 ? { blur, shadows: [] } : null, more };
  }
  const shadows: SvgShadow[] = [];
  // Effects one after another, each ending where it is merged or blended in.
  let run: XmlElement[] = [];
  const close = () => {
    const offset = run.find((each) => each.name === 'feOffset');
    const blur = run.find((each) => each.name === 'feGaussianBlur');
    if (offset || blur) {
      const painted =
        [...run]
          .reverse()
          .map((each) =>
            each.name === 'feColorMatrix'
              ? matrixColor(each)
              : each.name === 'feFlood'
                ? floodOf(each, styleOf(each))
                : null,
          )
          .find((each) => each && each.opacity > 0) ?? null;
      const inner = run.some(
        (each) =>
          each.name === 'feComposite' &&
          each.attrs.operator === 'arithmetic' &&
          number(each.attrs.k2) < 0,
      );
      const { dx, dy } = along(
        number(offset?.attrs.dx),
        number(offset?.attrs.dy),
      );
      // Grown (a drop) or shrunk (an inner one) before it blurs.
      const morph = run.find((each) => each.name === 'feMorphology');
      const spread = morph
        ? (numbersOf(morph.attrs.radius ?? '0')[0] ?? 0) * scale
        : 0;
      shadows.push({
        inner,
        dx,
        dy,
        blur: (blur ? deviation(blur) : 0) * scale,
        color: painted?.color ?? '#000000',
        opacity: painted?.opacity ?? 1,
        ...(spread > 0 ? { spread } : {}),
      });
    }
    run = [];
  };
  for (const each of primitives) {
    if (each.name === 'feDropShadow') {
      close();
      const flood = floodOf(each, styleOf(each));
      const { dx, dy } = along(
        number(each.attrs.dx, 2),
        number(each.attrs.dy, 2),
      );
      shadows.push({
        inner: false,
        dx,
        dy,
        blur: number(each.attrs.stdDeviation, 2) * scale,
        ...flood,
      });
      continue;
    }
    run.push(each);
    if (each.name === 'feBlend' || each.name === 'feMerge') close();
  }
  close();
  return { filter: shadows.length ? { shadows } : null, more };
}

/** A CSS amount: a number or a percentage, `fallback` when left out. */
function amountOf(text: string, fallback: number): number {
  const trimmed = text.trim();
  if (!trimmed) return fallback;
  const n = Number.parseFloat(trimmed);
  if (!Number.isFinite(n)) return fallback;
  return trimmed.endsWith('%') ? n / 100 : n;
}

/** A CSS angle in degrees (deg, rad, grad, turn; a bare 0). */
function degreesOf(text: string): number {
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n)) return 0;
  if (/turn$/i.test(text.trim())) return n * 360;
  if (/grad$/i.test(text.trim())) return n * 0.9;
  if (/rad$/i.test(text.trim())) return (n * 180) / Math.PI;
  return n;
}

const unit = (n: number) => Math.min(1, Math.max(0, n));

/**
 * CSS filter functions: `blur(…)`, `drop-shadow(…)`, the color functions
 * (in order, as one matrix) and `opacity(…)`; null for other values.
 */
export function cssFilter(value: string, matrix: Affine): ReadFilter | null {
  const functions = [
    ...value.matchAll(/([a-z-]+)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/gi),
  ];
  if (!functions.length) return null;
  const scale = Math.sqrt(
    Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]),
  );
  const px = (text: string) => number(text.replace(/px$/i, ''));
  const filter: SvgFilter = { shadows: [] };
  let more = false;
  const change = (by: ColorMatrix) => {
    filter.colors = thenColors(filter.colors ?? SAME_COLORS, by);
  };
  for (const [, raw, args] of functions) {
    const name = raw.toLowerCase();
    if (name === 'blur') filter.blur = px(args.trim()) * scale;
    else if (name === 'drop-shadow') {
      const color =
        /(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)\s*$/i.exec(
          args.trim(),
        );
      const lengths = args
        .replace(color?.[0] ?? '', '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(px);
      const parsed = parseColor(color?.[0] ?? 'black') ?? {
        hex: '#000000',
        alpha: 1,
      };
      filter.shadows.push({
        inner: false,
        dx: (lengths[0] ?? 0) * scale,
        dy: (lengths[1] ?? 0) * scale,
        // CSS gives the blur's radius: twice its standard deviation.
        blur: ((lengths[2] ?? 0) / 2) * scale,
        color: parsed.hex,
        opacity: parsed.alpha,
      });
    } else if (name === 'grayscale') change(grayscale(unit(amountOf(args, 1))));
    else if (name === 'sepia') change(sepia(unit(amountOf(args, 1))));
    else if (name === 'saturate') change(saturation(amountOf(args, 1)));
    else if (name === 'hue-rotate') change(hueTurn(degreesOf(args)));
    else if (name === 'invert') {
      const a = unit(amountOf(args, 1));
      change(linear(1 - 2 * a, a));
    } else if (name === 'brightness') change(linear(amountOf(args, 1), 0));
    else if (name === 'contrast') {
      const a = amountOf(args, 1);
      change(linear(a, 0.5 - 0.5 * a));
    } else if (name === 'opacity') {
      filter.opacity = (filter.opacity ?? 1) * unit(amountOf(args, 1));
    } else more = true;
  }
  return {
    filter:
      filter.blur ||
      filter.shadows.length ||
      filter.colors ||
      filter.opacity !== undefined
        ? filter
        : null,
    more,
  };
}
