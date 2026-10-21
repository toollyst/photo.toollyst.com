import type { Affine } from '../../core/affine';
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
 * channels. Lengths come out in the drawing's pixels. Pure.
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
 * What a filter does that layers can: a blur (standard deviation, in
 * pixels), shadows, a change of colors and an opacity (0–1).
 */
export type SvgFilter = {
  blur?: number;
  shadows: SvgShadow[];
  colors?: ColorMatrix;
  /** The colors are changed in linear light (SVG's default), not in sRGB. */
  linearColors?: boolean;
  opacity?: number;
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

/**
 * A filter that only changes colors (color matrices one after another
 * from what is drawn, all in sRGB or all in linear light), with a blur
 * after them or none: that change, or null.
 */
function colorsOnly(
  primitives: XmlElement[],
  srgb: (element: XmlElement) => boolean,
  deviation: (element: XmlElement) => number,
): { colors: ColorMatrix; blur: number; linear: boolean } | null {
  let colors = SAME_COLORS;
  let blur = 0;
  let last: string | undefined;
  let linear: boolean | undefined;
  for (const [index, each] of primitives.entries()) {
    const from = each.attrs.in;
    const chained =
      from === undefined ||
      (index === 0 ? from === 'SourceGraphic' : from === last);
    if (!chained) return null;
    if (each.name === 'feColorMatrix' && !blur) {
      const matrix = colorMatrixOf(each);
      if (!matrix) return null;
      // One mixer works in one space.
      if (linear === undefined) linear = !srgb(each);
      else if (linear !== !srgb(each)) return null;
      colors = thenColors(colors, matrix);
    } else if (each.name === 'feGaussianBlur' && !blur) {
      blur = deviation(each);
      if (!(blur > 0)) return null;
    } else return null;
    last = each.attrs.result;
  }
  return colors === SAME_COLORS
    ? null
    : { colors, blur, linear: linear ?? false };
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
        colors: changed.colors,
        ...(changed.linear ? { linearColors: true } : {}),
        ...(blur > 0 ? { blur } : {}),
      },
      more: false,
    };
  }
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
      shadows.push({
        inner,
        dx,
        dy,
        blur: (blur ? deviation(blur) : 0) * scale,
        color: painted?.color ?? '#000000',
        opacity: painted?.opacity ?? 1,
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
