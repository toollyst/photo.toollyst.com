import type { Affine } from '../../core/affine';
import { numbersOf } from './geometry';
import { parseColor } from './style';
import type { XmlElement } from './xml';

/*
 * An SVG filter read as what layers can do with it: a Gaussian blur of
 * what is drawn, and shadows (drop or inner), as drawing programs write
 * them: `feDropShadow`, the classic blur-and-offset of `SourceAlpha`, or a
 * Figma-style chain per effect (offset, blur, a color matrix's color and
 * opacity, an `arithmetic` composite for an inner one). Lengths come out
 * in the drawing's pixels. Pure.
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

/** What a filter does that layers can: a blur (standard deviation, in pixels) and shadows. */
export type SvgFilter = { blur?: number; shadows: SvgShadow[] };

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

/** CSS filter functions: `blur(…)` and `drop-shadow(…)`; null for other values. */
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
  for (const [, name, args] of functions) {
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
    } else more = true;
  }
  return {
    filter: filter.blur || filter.shadows.length ? filter : null,
    more,
  };
}
