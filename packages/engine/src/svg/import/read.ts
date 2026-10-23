import {
  type Affine,
  affinePoint,
  affineScale,
  decomposeAffine,
  IDENTITY_AFFINE,
  multiplyAffine,
  translateAffine,
} from '../../core/affine';
import {
  type ColorStop,
  type GradientStop,
  MAX_STOPS,
  stopsAsEnds,
} from '../../core/paint-geometry';
import type { PathData, PathXY } from '../../core/vector-path';
import {
  cssFilter,
  type ReadFilter,
  readFilter,
  type SvgFilter,
} from './filter';
import {
  ellipsePath,
  numbersOf,
  parsePathData,
  parseTransform,
  rectPath,
  transformPath,
} from './geometry';
import {
  ownStyle,
  parseColor,
  parseStyleSheet,
  type Rgba,
  type StyleSheet,
} from './style';
import { parseXml, textOf, type XmlElement, xmlText } from './xml';

/*
 * An SVG file read as what the editor can make of it: groups of paths,
 * rectangles and ellipses, text and pictures, in the file's own pixels,
 * transforms flattened into them, each with the outline of the clip path
 * it is drawn within, its mask, pattern fills and filter (blurs and
 * shadows). What it can't make (other filter effects, text on a path …)
 * is named in `skipped`. Pure: the
 * editor turns a drawing into layers (doc `importSvgLayers`).
 */

/**
 * A fill or outline: a color, a gradient through its colors at an angle,
 * or one from the middle of the item out to its sides. A gradient has its
 * colors as layers keep them (`stopsAsEnds`): the start, the end, and the
 * stops between.
 */
export type SvgPaint =
  | { kind: 'color'; color: string; opacity: number }
  | {
      kind: 'gradient';
      from: string;
      to: string;
      stops: ColorStop[];
      /** Degrees, 0 left to right, 90 top to bottom, as the layers' gradients. */
      angle: number;
      opacity: number;
    }
  | {
      kind: 'radial';
      from: string;
      to: string;
      stops: ColorStop[];
      opacity: number;
    }
  | SvgPattern;

/**
 * A pattern fill: one repeat's artwork, in the drawing's pixels with the
 * repeat's corner at 0, 0 and not turned; the artwork's bounds and the
 * repeat's size in the same pixels; how far the pattern is turned.
 */
export type SvgPattern = {
  kind: 'pattern';
  /** The same for each use of one pattern at one size. */
  key: string;
  items: SvgPart[];
  art: Bounds;
  tile: { width: number; height: number };
  /** Degrees, clockwise. */
  angle: number;
  opacity: number;
  /** Its first color, for what takes only a color (an outline, text). */
  color: string;
};

/** An item's own bounds, in its own units. */
export type Bounds = { x: number; y: number; width: number; height: number };

type Look = {
  fill: SvgPaint | null;
  fillRule: 'nonzero' | 'evenodd';
  stroke: SvgPaint | null;
  /** In the drawing's pixels. */
  strokeWidth: number;
  dash: 'solid' | 'dashed' | 'dotted';
  /** Its dash and gap lengths as the file has them, in the drawing's pixels; none when solid. */
  dashes: number[];
  cap: 'butt' | 'round' | 'square';
  join: 'miter' | 'round' | 'bevel';
  miterLimit: number;
  /** 0–1, the element's own and its groups' together. */
  opacity: number;
};

/** A box in the drawing's pixels: its centre, sides and turn (radians). */
export type SvgBox = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
};

/**
 * What an SVG mask draws, in the drawing's pixels: where it is bright (or,
 * `alpha`, only where it is drawn) what it masks shows.
 */
export type SvgMask = { items: SvgPart[]; alpha?: boolean };

/**
 * Where an item (or a group) shows: its clip path's outline, in the
 * drawing's pixels, every part closed, and its mask. None: everywhere.
 */
type Clipped = { clip?: PathData; mask?: SvgMask; filter?: SvgFilter };

export type SvgItem = Clipped &
  (
    | ({ type: 'path'; name: string; path: PathData } & Look)
    | ({
        type: 'shape';
        name: string;
        shape: 'rect' | 'ellipse';
        box: SvgBox;
        /** A rectangle's corner radius, in pixels. */
        radius: number;
        /** The same outline as path data, for when a shape won't do. */
        path: PathData;
      } & Look)
    | {
        type: 'text';
        name: string;
        text: string;
        /** Where the first line's baseline starts (by `anchor`), in pixels. */
        x: number;
        y: number;
        angle: number;
        /** Font size and line spacing, in pixels. */
        size: number;
        lineHeight: number;
        anchor: 'start' | 'middle' | 'end';
        family: string;
        weight: number;
        /** Set in italics (`font-style` italic or oblique). */
        italic: boolean;
        color: string;
        opacity: number;
      }
    | {
        type: 'image';
        name: string;
        href: string;
        box: SvgBox;
        opacity: number;
      }
  );

/**
 * A `<g>` inside a group that has an opacity or a clip path of its own:
 * the editor makes a layer in the group's layer of it, so it fades and
 * clips as one (overlaps and all), as in the file.
 */
export type SvgNested = Clipped & {
  type: 'group';
  name: string;
  /** 0–1, its own. */
  opacity: number;
  items: SvgPart[];
};

/** What a group holds: things drawn, and groups in it. */
export type SvgPart = SvgItem | SvgNested;

/** A group the editor makes one layer of. */
export type SvgGroup = Clipped & {
  name: string;
  opacity: number;
  items: SvgPart[];
};

export type SvgDrawing = {
  /** The drawing's size, in pixels. */
  width: number;
  height: number;
  groups: SvgGroup[];
  /** What it has that does not come in, in plain words, each once. */
  skipped: string[];
};

/** The longest filter an SVG filter layer holds. */
const MAX_FILTER_MARKUP = 20000;

/**
 * The most items one file brings in: a document holds Illustrator's 30,000
 * layers (the user, 2026-10-23), so a drawing that large comes in whole.
 */
export const MAX_SVG_ITEMS = 30_000;

/**
 * Elements read per item allowed, `<use>` copies included: a file of a
 * few hundred bytes can use a group that uses a group … ten times each,
 * asking for billions, and stopping only at `maxItems` would still walk
 * them all.
 */
const VISITS_PER_ITEM = 20;

const STYLE_PROPS = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'opacity',
  'display',
  'visibility',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'clip-path',
  'mask',
  'filter',
  'stop-color',
  'stop-opacity',
] as const;

/** Properties children take from their parents. */
const INHERITED = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'visibility',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
]);

/** Not drawn where they stand. */
const NOT_DRAWN = new Set([
  'defs',
  'symbol',
  'clipPath',
  'mask',
  'pattern',
  'marker',
  'linearGradient',
  'radialGradient',
  'filter',
  'style',
  'title',
  'desc',
  'metadata',
  'namedview',
  'script',
  'foreignObject',
]);

const UNITS: Record<string, number> = {
  px: 1,
  pt: 4 / 3,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
  em: 16,
  ex: 8,
};

/** A length in pixels; `%` of `whole`. */
function length(value: string | undefined, whole = 0): number | null {
  if (value === undefined) return null;
  const match =
    /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z%]*)\s*$/i.exec(value);
  if (!match) return null;
  const n = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === '%') return (n * whole) / 100;
  return n * (UNITS[unit || 'px'] ?? 1);
}

type Context = {
  matrix: Affine;
  style: Record<string, string>;
  opacity: number;
  /** The clip path the item is drawn within, in the drawing's pixels. */
  clip?: PathData;
  /** The mask it is drawn through. */
  mask?: SvgMask;
  /** The filter (blur, shadows) it is drawn through. */
  filter?: SvgFilter;
};

class Reader {
  readonly ids = new Map<string, XmlElement>();
  readonly sheet: StyleSheet = [];
  readonly skipped = new Set<string>();
  readonly groups: SvgGroup[] = [];
  private count = 0;
  private dropped = 0;
  /** Elements walked so far, each `<use>` copy again. */
  private visits = 0;
  private using = new Set<XmlElement>();
  /** Drawing a mask's (or a pattern's) own content: no mask in it. */
  private within = false;

  constructor(
    root: XmlElement,
    private readonly maxItems: number,
  ) {
    this.index(root);
  }

  private index(element: XmlElement) {
    if (element.attrs.id) this.ids.set(element.attrs.id, element);
    if (element.name === 'style') parseStyleSheet(textOf(element), this.sheet);
    for (const child of element.children) {
      if (typeof child !== 'string') this.index(child);
    }
  }

  get extra() {
    return this.dropped;
  }

  skip(what: string) {
    this.skipped.add(what);
  }

  /** The element's style, with what its parents pass down. */
  styleOf(element: XmlElement, parent: Record<string, string>) {
    const inherited = Object.fromEntries(
      Object.entries(parent).filter(([key]) => INHERITED.has(key)),
    );
    const own = ownStyle(element, this.sheet, STYLE_PROPS);
    return { ...inherited, ...own };
  }

  private referenced(value: string | undefined) {
    const id = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(value ?? '')?.[1];
    return id ? this.ids.get(id) : undefined;
  }

  /** A gradient's stops, following `href` to the one that has them. */
  private stopsOf(gradient: XmlElement, depth = 0): XmlElement[] {
    const stops = gradient.children.filter(
      (child): child is XmlElement =>
        typeof child !== 'string' && child.name === 'stop',
    );
    if (stops.length || depth > 4) return stops;
    const href = gradient.attrs.href ?? gradient.attrs['xlink:href'];
    const linked = href?.startsWith('#')
      ? this.ids.get(href.slice(1))
      : undefined;
    return linked ? this.stopsOf(linked, depth + 1) : [];
  }

  /**
   * A gradient's colors in order along it (0–1), placed as SVG places them:
   * none before the one ahead of it. A stop that shows not at all is
   * `transparent`.
   */
  private gradientStops(gradient: XmlElement): GradientStop[] {
    let last = 0;
    return this.stopsOf(gradient).map((stop) => {
      const color = this.stopColor(stop);
      const offset = (stop.attrs.offset ?? '0').trim();
      const at = Number.parseFloat(offset) / (offset.endsWith('%') ? 100 : 1);
      last = Math.max(last, Number.isFinite(at) ? clamp01(at) : last);
      return { at: last, color: color.alpha > 0 ? color.hex : 'transparent' };
    });
  }

  private stopColor(stop: XmlElement): Rgba {
    const style = ownStyle(stop, this.sheet, STYLE_PROPS);
    const color = parseColor(style['stop-color'] ?? 'black') ?? {
      hex: '#000000',
      alpha: 1,
    };
    const opacity = Number.parseFloat(style['stop-opacity'] ?? '1');
    return {
      hex: color.hex,
      alpha: color.alpha * (Number.isFinite(opacity) ? opacity : 1),
    };
  }

  /** A fill or stroke value as paint; null for none. */
  paintOf(
    value: string | undefined,
    opacityValue: string | undefined,
    style: Record<string, string>,
    matrix: Affine,
    bounds: Bounds,
  ): SvgPaint | null {
    const opacity = clamp01(Number.parseFloat(opacityValue ?? '1'));
    if (value === undefined || value === 'none') return null;
    if (value.startsWith('url(')) {
      const target = this.referenced(value);
      if (target?.name === 'pattern') {
        const pattern = this.patternOf(target, matrix, bounds, opacity);
        if (pattern) return pattern;
      }
      if (!target) {
        const fallback = value.replace(/^url\([^)]*\)\s*/, '');
        return fallback
          ? this.paintOf(fallback, opacityValue, style, matrix, bounds)
          : null;
      }
      const stops = this.gradientStops(target);
      if (!stops.length) return null;
      const first = this.stopColor(this.stopsOf(target)[0]);
      const gradient =
        target.name === 'linearGradient' || target.name === 'radialGradient';
      const colors = stopsAsEnds(stops);
      if (
        gradient &&
        stops.filter((stop) => stop.at > 0 && stop.at < 1).length > MAX_STOPS
      ) {
        this.skip('gradients with more than 16 colors (some are left out)');
      }
      const box =
        (target.attrs.gradientUnits ?? 'objectBoundingBox') ===
        'objectBoundingBox';
      const coord = (key: string, fallback: string, whole: number) =>
        length(target.attrs[key] ?? fallback, box ? 1 : whole) ?? 0;
      if (target.name === 'radialGradient' && stops.length > 1) {
        // Radial fills run from the middle out to the item's sides: say so
        // when this one sits elsewhere.
        const cx = coord('cx', '50%', bounds.width);
        const cy = coord('cy', '50%', bounds.height);
        const r = coord('r', '50%', bounds.width);
        const inBox = (value: number, start: number, side: number) =>
          box ? value : side ? (value - start) / side : 0.5;
        const middle = [
          inBox(cx, bounds.x, bounds.width),
          inBox(cy, bounds.y, bounds.height),
          inBox(r, 0, bounds.width),
          inBox(r, 0, bounds.height),
        ].every((value) => Math.abs(value - 0.5) < 0.02);
        const focus =
          coord('fx', target.attrs.cx ?? '50%', bounds.width) === cx &&
          coord('fy', target.attrs.cy ?? '50%', bounds.height) === cy;
        if (!middle || !focus || target.attrs.gradientTransform) {
          this.skip('radial gradients off the middle (drawn from the middle)');
        }
        return { kind: 'radial', ...colors, opacity };
      }
      if (target.name === 'linearGradient' && stops.length > 1) {
        const x1 = coord('x1', '0%', bounds.width);
        const y1 = coord('y1', '0%', bounds.height);
        const x2 = coord('x2', '100%', bounds.width);
        const y2 = coord('y2', '0%', bounds.height);
        let dx = (x2 - x1) * (box ? bounds.width : 1);
        let dy = (y2 - y1) * (box ? bounds.height : 1);
        const turn = multiplyAffine(
          matrix,
          parseTransform(target.attrs.gradientTransform),
        );
        const through = {
          x: turn[0] * dx + turn[2] * dy,
          y: turn[1] * dx + turn[3] * dy,
        };
        dx = through.x;
        dy = through.y;
        const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        return { kind: 'gradient', ...colors, angle, opacity };
      }
      if (!gradient) this.skip('pattern fills (their first color)');
      return {
        kind: 'color',
        color: first.hex,
        opacity: opacity * first.alpha,
      };
    }
    const resolved =
      value === 'currentColor' || value === 'currentcolor'
        ? (style.color ?? 'black')
        : value;
    const color = parseColor(resolved);
    if (!color) return null;
    return { kind: 'color', color: color.hex, opacity: opacity * color.alpha };
  }

  /**
   * A `<pattern>` as a fill of the element `bounds` drawn through `matrix`:
   * its content walked into one repeat. Null when it can't be (skewed, in a
   * mask or pattern, or nothing in it).
   */
  private patternOf(
    target: XmlElement,
    matrix: Affine,
    bounds: Bounds,
    opacity: number,
  ): SvgPattern | null {
    if (this.within) return null;
    const turn = parseTransform(target.attrs.patternTransform);
    const whole = decomposeAffine(multiplyAffine(matrix, turn));
    if (!whole) return null;
    const box =
      (target.attrs.patternUnits ?? 'objectBoundingBox') ===
      'objectBoundingBox';
    const side = (key: string, of: number) =>
      (length(target.attrs[key], box ? 1 : of) ?? 0) * (box ? of : 1);
    const w = side('width', bounds.width);
    const h = side('height', bounds.height);
    if (w <= 0 || h <= 0) return null;
    const scale: Affine = [whole.sx, 0, 0, whole.sy, 0, 0];
    const content: Affine = target.attrs.viewBox
      ? viewBoxMatrix(target, w, h)
      : target.attrs.patternContentUnits === 'objectBoundingBox'
        ? [bounds.width, 0, 0, bounds.height, 0, 0]
        : IDENTITY_AFFINE;
    const holder: SvgNested = {
      type: 'group',
      name: '',
      opacity: 1,
      items: [],
    };
    this.within = true;
    for (const child of target.children) {
      if (typeof child === 'string') continue;
      this.walk(
        child,
        {
          matrix: multiplyAffine(scale, content),
          style: this.styleOf(target, {}),
          opacity: 1,
        },
        holder,
      );
    }
    this.within = false;
    const art = partsBounds(holder.items);
    if (!art || art.width <= 0 || art.height <= 0) return null;
    return {
      kind: 'pattern',
      key: `${target.attrs.id}:${whole.sx}:${whole.sy}`,
      items: holder.items,
      art,
      tile: { width: w * whole.sx, height: h * whole.sy },
      angle: (whole.rotation * 180) / Math.PI,
      opacity,
      color: firstColor(holder.items) ?? '#000000',
    };
  }

  lookOf(
    style: Record<string, string>,
    context: Context,
    bounds: Bounds,
  ): Look {
    const scale = affineScale(context.matrix);
    const width = (length(style['stroke-width'] ?? '1', 100) ?? 1) * scale;
    const stroke =
      width > 0
        ? this.paintOf(
            style.stroke,
            style['stroke-opacity'],
            style,
            context.matrix,
            bounds,
          )
        : null;
    const pattern = numbersOf(style['stroke-dasharray'] ?? 'none');
    const dashes = pattern.filter((n) => n > 0);
    const cap = style['stroke-linecap'];
    const join = style['stroke-linejoin'];
    return {
      fill: this.paintOf(
        style.fill ?? 'black',
        style['fill-opacity'],
        style,
        context.matrix,
        bounds,
      ),
      fillRule: style['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero',
      stroke,
      strokeWidth: stroke ? width : 0,
      dash: !dashes.length
        ? 'solid'
        : Math.min(...dashes) * scale <= width * 1.01
          ? 'dotted'
          : 'dashed',
      // An odd list repeats to be even, as SVG draws it.
      dashes: dashes.length
        ? (pattern.length % 2 ? [...pattern, ...pattern] : pattern).map(
            (n) => Math.max(0, n) * scale,
          )
        : [],
      cap: cap === 'round' || cap === 'square' ? cap : 'butt',
      join:
        join === 'round' || join === 'bevel'
          ? join
          : // arcs and miter-clip are near enough to a miter.
            'miter',
      miterLimit: Math.max(1, Number(style['stroke-miterlimit']) || 4),
      opacity: context.opacity,
    };
  }

  add(
    group: SvgGroup | SvgNested,
    item: SvgItem,
    { clip, mask, filter }: Pick<Context, 'clip' | 'mask' | 'filter'>,
  ) {
    if (this.count >= this.maxItems) {
      this.dropped++;
      return;
    }
    this.count++;
    group.items.push({
      ...item,
      ...(clip ? { clip } : {}),
      ...(mask ? { mask } : {}),
      ...(filter ? { filter } : {}),
    });
  }

  /**
   * A `<filter>` whole, for an SVG filter layer: its markup with what the
   * style sheet gives its primitives written in, and where its user space
   * is. Null when it is in the box's units, or drawn turned, slanted or
   * stretched, or too long.
   */
  private wholeFilter(
    target: XmlElement,
    matrix: Affine,
  ): NonNullable<SvgFilter['svg']> | null {
    if (target.attrs.primitiveUnits === 'objectBoundingBox') return null;
    const [a, b, c, d, e, f] = matrix;
    const upright =
      a > 0 &&
      Math.abs(b) < 1e-6 * a &&
      Math.abs(c) < 1e-6 * a &&
      Math.abs(a - d) < 1e-6 * a;
    if (!upright) return null;
    const STYLED = [
      'flood-color',
      'flood-opacity',
      'lighting-color',
      'color-interpolation-filters',
    ];
    const markup = xmlText(target, (each) => {
      const own = ownStyle(each, this.sheet, STYLED);
      return Object.fromEntries(
        STYLED.flatMap((key) => (own[key] ? [[key, own[key]]] : [])),
      );
    });
    if (markup.length > MAX_FILTER_MARKUP) return null;
    // + 0: no negative zero.
    return { markup, unit: a, originX: -e / a + 0, originY: -f / a + 0 };
  }

  /**
   * What the filter `value` does (a `<filter>` by url, or CSS functions),
   * through `matrix`; undefined when none. Says what does not come in.
   */
  private filterOf(value: string, matrix: Affine): SvgFilter | undefined {
    const target = this.referenced(value);
    const read: ReadFilter | null =
      target?.name === 'filter'
        ? readFilter(target, matrix, (each) =>
            ownStyle(each, this.sheet, [
              'flood-color',
              'flood-opacity',
              'color-interpolation-filters',
            ]),
          )
        : value.startsWith('url(')
          ? null
          : cssFilter(value, matrix);
    if (!read) return undefined;
    if (read.more || (!read.filter && target)) {
      const whole = target ? this.wholeFilter(target, matrix) : null;
      if (whole) return { shadows: [], svg: whole };
      this.skip('filter effects other than blurs, shadows and color changes');
    }
    const filter = read.filter;
    if (!filter) return undefined;
    const drops = filter.shadows.filter((each) => !each.inner);
    const inners = filter.shadows.filter((each) => each.inner);
    if (drops.length > 1 || inners.length > 1) {
      this.skip('more than one shadow of a kind (the first is kept)');
    }
    return filter;
  }

  /**
   * What the mask `value` names draws, for `element` drawn through
   * `matrix`. Undefined when it names none (nothing is masked, as browsers
   * draw it); null when it can't be had (bounding-box units on a group, or
   * a mask within a mask).
   */
  private maskOf(
    value: string,
    element: XmlElement,
    matrix: Affine,
  ): SvgMask | null | undefined {
    const target = this.referenced(value);
    if (target?.name !== 'mask') return undefined;
    if (this.within) return null;
    let m = matrix;
    if (target.attrs.maskContentUnits === 'objectBoundingBox') {
      const box = this.boundsIn(element);
      if (!box) return null;
      m = multiplyAffine(m, [box.width, 0, 0, box.height, box.x, box.y]);
    }
    const holder: SvgNested = {
      type: 'group',
      name: '',
      opacity: 1,
      items: [],
    };
    const context: Context = {
      matrix: m,
      style: this.styleOf(target, {}),
      opacity: 1,
    };
    this.within = true;
    for (const child of target.children) {
      if (typeof child !== 'string') this.walk(child, context, holder);
    }
    this.within = false;
    const type = ownStyle(target, this.sheet, ['mask-type'])['mask-type'];
    return {
      items: holder.items,
      ...(type === 'alpha' ? { alpha: true } : {}),
    };
  }

  /**
   * The outline of the clip path `value` names, for `element` drawn through
   * `matrix`: in the drawing's pixels, every part closed. Undefined when
   * it names none (nothing is clipped, as browsers draw it); null when it
   * holds what an outline can't keep (text, or bounding-box units on a
   * group).
   */
  private clipOf(
    value: string,
    element: XmlElement,
    matrix: Affine,
  ): PathData | null | undefined {
    const target = this.referenced(value);
    if (target?.name !== 'clipPath') return undefined;
    let m = matrix;
    if (target.attrs.clipPathUnits === 'objectBoundingBox') {
      const box =
        element.name === 'image'
          ? {
              x: length(element.attrs.x) ?? 0,
              y: length(element.attrs.y) ?? 0,
              width: length(element.attrs.width) ?? 0,
              height: length(element.attrs.height) ?? 0,
            }
          : this.shapeOf(element)?.bounds;
      if (!box) return null;
      m = multiplyAffine(m, [box.width, 0, 0, box.height, box.x, box.y]);
    }
    const path = this.outlineOf(
      target,
      multiplyAffine(m, parseTransform(target.attrs.transform)),
    );
    return path?.length
      ? path.map((subpath) => ({ ...subpath, closed: true }))
      : null;
  }

  /** What a clip path's children outline, through `matrix`; null when one is not an outline. */
  private outlineOf(container: XmlElement, matrix: Affine): PathData | null {
    const path: PathData = [];
    for (const child of container.children) {
      if (typeof child === 'string') continue;
      if (ownStyle(child, this.sheet, STYLE_PROPS).display === 'none') {
        continue;
      }
      const part = this.outlineOfOne(child, matrix);
      if (!part) return null;
      path.push(...part);
    }
    return path;
  }

  /** One shape of a clip path (or one it uses), through `matrix`. */
  private outlineOfOne(
    element: XmlElement,
    matrix: Affine,
    depth = 0,
  ): PathData | null {
    const m = multiplyAffine(matrix, parseTransform(element.attrs.transform));
    if (element.name === 'use') {
      const href = element.attrs.href ?? element.attrs['xlink:href'];
      const target = href?.startsWith('#')
        ? this.ids.get(href.slice(1))
        : undefined;
      if (!target || depth > 4) return [];
      return this.outlineOfOne(
        target,
        multiplyAffine(
          m,
          translateAffine(
            length(element.attrs.x) ?? 0,
            length(element.attrs.y) ?? 0,
          ),
        ),
        depth + 1,
      );
    }
    const shape = this.shapeOf(element);
    return shape ? transformPath(shape.path, m) : null;
  }

  /**
   * What an element draws into `group`, its children's too. A top-level
   * group's own opacity (`own` false) is its layer's, not its items'.
   */
  walk(
    element: XmlElement,
    parent: Context,
    group: SvgGroup | SvgNested,
    own = true,
  ) {
    if (NOT_DRAWN.has(element.name)) return;
    // Full: nothing more comes in, so the rest is not read (a drawing that
    // uses itself over and over would ask for billions of shapes).
    if (this.count >= this.maxItems) {
      this.dropped++;
      return;
    }
    if (++this.visits > this.maxItems * VISITS_PER_ITEM) {
      this.skip('the rest of a drawing that repeats itself too many times');
      return;
    }
    const style = this.styleOf(element, parent.style);
    if (style.display === 'none') return;
    const matrix = multiplyAffine(
      parent.matrix,
      parseTransform(element.attrs.transform),
    );
    const context: Context = {
      matrix,
      style,
      opacity:
        parent.opacity *
        (own ? clamp01(Number.parseFloat(style.opacity ?? '1')) : 1),
      clip: parent.clip,
      mask: parent.mask,
      filter: parent.filter,
    };
    const clipValue = style['clip-path'];
    if (clipValue && clipValue !== 'none') {
      const clip = this.clipOf(clipValue, element, matrix);
      if (clip === null) this.skip('clip paths');
      else if (clip && !own) group.clip = clip;
      else if (clip) {
        if (context.clip) {
          this.skip('clip paths within clip paths (the inner one is kept)');
        }
        context.clip = clip;
      }
    }
    const maskValue = style.mask;
    if (maskValue && maskValue !== 'none') {
      const mask = this.maskOf(maskValue, element, matrix);
      if (mask === null) this.skip('masks');
      else if (mask && !own) group.mask = mask;
      else if (mask) context.mask = mask;
    }
    const filterValue = style.filter;
    if (filterValue && filterValue !== 'none' && !this.within) {
      const filter = this.filterOf(filterValue, matrix);
      if (filter && !own) group.filter = filter;
      else if (filter) context.filter = filter;
    }
    const hidden =
      style.visibility === 'hidden' || style.visibility === 'collapse';
    const name =
      element.attrs['inkscape:label'] ??
      element.attrs['data-name'] ??
      element.attrs.id ??
      '';
    switch (element.name) {
      case 'g':
      case 'a':
      case 'switch': {
        const children = element.children.filter(
          (child): child is XmlElement => typeof child !== 'string',
        );
        const fades = clamp01(Number.parseFloat(style.opacity ?? '1')) < 1;
        const clips = !!clipValue && clipValue !== 'none' && !!context.clip;
        const masks = !!context.mask && context.mask !== parent.mask;
        const filters = !!context.filter && context.filter !== parent.filter;
        if (
          own &&
          element.name === 'g' &&
          (fades || clips || masks || filters)
        ) {
          // A layer in the layer: its opacity and clip are its own, not its
          // items'.
          const nested: SvgNested = {
            type: 'group',
            name,
            opacity: clamp01(Number.parseFloat(style.opacity ?? '1')),
            items: [],
            ...(context.clip ? { clip: context.clip } : {}),
            ...(context.mask ? { mask: context.mask } : {}),
            ...(context.filter ? { filter: context.filter } : {}),
          };
          const inside: Context = {
            ...context,
            opacity: parent.opacity,
            clip: undefined,
            mask: undefined,
            filter: undefined,
          };
          for (const child of children) this.walk(child, inside, nested);
          if (nested.items.length) group.items.push(nested);
          return;
        }
        for (const child of element.name === 'switch'
          ? children.slice(0, 1)
          : children) {
          this.walk(child, context, group);
        }
        return;
      }
      case 'svg': {
        const inner = multiplyAffine(
          multiplyAffine(
            matrix,
            translateAffine(
              length(element.attrs.x) ?? 0,
              length(element.attrs.y) ?? 0,
            ),
          ),
          viewBoxMatrix(
            element,
            length(element.attrs.width) ?? 0,
            length(element.attrs.height) ?? 0,
          ),
        );
        for (const child of element.children) {
          if (typeof child !== 'string')
            this.walk(child, { ...context, matrix: inner }, group);
        }
        return;
      }
      case 'use': {
        const href = element.attrs.href ?? element.attrs['xlink:href'];
        const target = href?.startsWith('#')
          ? this.ids.get(href.slice(1))
          : undefined;
        if (!target || this.using.has(target)) return;
        const moved = multiplyAffine(
          matrix,
          translateAffine(
            length(element.attrs.x) ?? 0,
            length(element.attrs.y) ?? 0,
          ),
        );
        this.using.add(target);
        const drawn =
          target.name === 'symbol' ? { ...target, name: 'g' } : target;
        this.walk(drawn, { ...context, matrix: moved }, group);
        this.using.delete(target);
        return;
      }
      case 'image': {
        if (hidden) return;
        const href = element.attrs.href ?? element.attrs['xlink:href'] ?? '';
        if (!href.startsWith('data:')) {
          this.skip('linked pictures (only pictures inside the file come in)');
          return;
        }
        if (href.startsWith('data:image/svg')) {
          this.skip('SVG pictures inside the file');
          return;
        }
        const w = length(element.attrs.width) ?? 0;
        const h = length(element.attrs.height) ?? 0;
        const x = length(element.attrs.x) ?? 0;
        const y = length(element.attrs.y) ?? 0;
        const box = boxOf(matrix, x, y, w, h);
        if (!box) {
          this.skip('skewed pictures');
          return;
        }
        this.add(
          group,
          {
            type: 'image',
            name: name || 'Picture',
            href,
            box,
            opacity: context.opacity,
          },
          context,
        );
        return;
      }
      case 'text':
        if (!hidden) this.text(element, context, group, name);
        return;
    }
    if (hidden) return;
    const shape = this.shapeOf(element);
    if (!shape) {
      if (
        !['g', 'svg'].includes(element.name) &&
        element.children.length === 0 &&
        !KNOWN.has(element.name)
      ) {
        this.skip('other kinds of elements');
      }
      return;
    }
    const drawnPath = transformPath(shape.path, matrix);
    if (!drawnPath.length) return;
    const bounds = shape.bounds;
    const look = this.lookOf(style, context, bounds);
    if (!look.fill && !look.stroke) return;
    const label = name || LABELS[element.name] || 'Path';
    const turned = shape.rect ? decomposeAffine(matrix) : null;
    if (shape.rect && turned) {
      const { x, y, width, height, rx, ry, ellipse } = shape.rect;
      const centre = affinePoint(matrix, {
        x: x + width / 2,
        y: y + height / 2,
      });
      const w = width * turned.sx;
      const h = height * turned.sy;
      const rX = rx * turned.sx;
      const rY = ry * turned.sy;
      // Rounded corners as a shape only when they are round, not oval.
      if (ellipse || Math.abs(rX - rY) < 0.5) {
        this.add(
          group,
          {
            type: 'shape',
            name: label,
            shape: ellipse ? 'ellipse' : 'rect',
            box: {
              cx: centre.x,
              cy: centre.y,
              width: w,
              height: h,
              angle: turned.rotation,
            },
            radius: ellipse ? 0 : rX,
            path: drawnPath,
            ...look,
          },
          context,
        );
        return;
      }
    }
    this.add(
      group,
      { type: 'path', name: label, path: drawnPath, ...look },
      context,
    );
  }

  /**
   * An element's bounding box in its own units (SVG's objectBoundingBox): a
   * shape's own, or a group's shapes' through their transforms. Null when
   * it has no shape.
   */
  private boundsIn(
    element: XmlElement,
    matrix = IDENTITY_AFFINE,
  ): Bounds | null {
    const shape = this.shapeOf(element);
    if (shape) return boundsOf(transformPath(shape.path, matrix));
    if (element.name !== 'g' && element.name !== 'a') return null;
    const parts = element.children.flatMap((child) => {
      if (typeof child === 'string' || NOT_DRAWN.has(child.name)) return [];
      const box = this.boundsIn(
        child,
        multiplyAffine(matrix, parseTransform(child.attrs.transform)),
      );
      return box ? [box] : [];
    });
    if (!parts.length) return null;
    const x = Math.min(...parts.map((b) => b.x));
    const y = Math.min(...parts.map((b) => b.y));
    return {
      x,
      y,
      width: Math.max(...parts.map((b) => b.x + b.width)) - x,
      height: Math.max(...parts.map((b) => b.y + b.height)) - y,
    };
  }

  /** The outline an element draws, in its own units, and its own bounds. */
  private shapeOf(element: XmlElement): {
    path: PathData;
    bounds: Bounds;
    rect?: {
      x: number;
      y: number;
      width: number;
      height: number;
      rx: number;
      ry: number;
      ellipse: boolean;
    };
  } | null {
    const a = element.attrs;
    const num = (key: string) => length(a[key]) ?? 0;
    switch (element.name) {
      case 'path': {
        const path = parsePathData(a.d ?? '');
        return { path, bounds: boundsOf(path) };
      }
      case 'rect': {
        const width = num('width');
        const height = num('height');
        if (width <= 0 || height <= 0) return null;
        let rx = length(a.rx) ?? length(a.ry) ?? 0;
        let ry = length(a.ry) ?? length(a.rx) ?? 0;
        rx = Math.min(rx, width / 2);
        ry = Math.min(ry, height / 2);
        return {
          path: rectPath(num('x'), num('y'), width, height, rx, ry),
          bounds: { x: num('x'), y: num('y'), width, height },
          rect: {
            x: num('x'),
            y: num('y'),
            width,
            height,
            rx,
            ry,
            ellipse: false,
          },
        };
      }
      case 'circle':
      case 'ellipse': {
        const rx = element.name === 'circle' ? num('r') : num('rx');
        const ry = element.name === 'circle' ? num('r') : num('ry');
        if (rx <= 0 || ry <= 0) return null;
        const cx = num('cx');
        const cy = num('cy');
        return {
          path: ellipsePath(cx, cy, rx, ry),
          bounds: { x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2 },
          rect: {
            x: cx - rx,
            y: cy - ry,
            width: rx * 2,
            height: ry * 2,
            rx: 0,
            ry: 0,
            ellipse: true,
          },
        };
      }
      case 'line': {
        const path: PathData = [
          {
            closed: false,
            points: [
              { x: num('x1'), y: num('y1') },
              { x: num('x2'), y: num('y2') },
            ],
          },
        ];
        return { path, bounds: boundsOf(path) };
      }
      case 'polyline':
      case 'polygon': {
        const n = numbersOf(a.points ?? '');
        const points: PathXY[] = [];
        for (let i = 0; i + 1 < n.length; i += 2)
          points.push({ x: n[i], y: n[i + 1] });
        if (points.length < 2) return null;
        const path: PathData = [{ closed: element.name === 'polygon', points }];
        return { path, bounds: boundsOf(path) };
      }
    }
    return null;
  }

  /** Text: one text layer when it is simple, its lines from tspans that start new lines. */
  private text(
    element: XmlElement,
    context: Context,
    group: SvgGroup | SvgNested,
    name: string,
  ) {
    const style = context.style;
    const lines: {
      text: string;
      x: number | null;
      y: number | null;
      dy: number;
    }[] = [];
    let current = {
      text: '',
      x: null as number | null,
      y: null as number | null,
      dy: 0,
    };
    lines.push(current);
    const size = length(style['font-size'] ?? '16', 16) ?? 16;
    const visit = (node: XmlElement, inherited: Record<string, string>) => {
      for (const child of node.children) {
        if (typeof child === 'string') {
          current.text += child;
          continue;
        }
        if (child.name === 'textPath') {
          this.skip('text on a path');
          continue;
        }
        if (child.name !== 'tspan') continue;
        const tspanStyle = this.styleOf(child, inherited);
        const own = ownStyle(child, this.sheet, STYLE_PROPS);
        if (
          own.fill ||
          own['font-size'] ||
          own['font-weight'] ||
          own['font-family']
        ) {
          this.skip('mixed styles within one text (the first style is kept)');
        }
        const y = length(child.attrs.y);
        const dy = numbersOf(child.attrs.dy ?? '')[0] ?? 0;
        if (y !== null || dy) {
          current = { text: '', x: length(child.attrs.x), y, dy };
          lines.push(current);
        }
        visit(child, tspanStyle);
      }
    };
    visit(element, style);
    const kept = lines
      .map((line) => ({ ...line, text: line.text.replace(/\s+/g, ' ').trim() }))
      .filter((line) => line.text);
    if (!kept.length) return;
    const fill = this.paintOf(
      style.fill ?? 'black',
      style['fill-opacity'],
      style,
      context.matrix,
      { x: 0, y: 0, width: 1, height: 1 },
    );
    if (!fill) return;
    const turned = decomposeAffine(context.matrix);
    if (!turned) {
      this.skip('skewed text');
      return;
    }
    const x0 =
      length(element.attrs.x) ?? numbersOf(element.attrs.x ?? '')[0] ?? 0;
    const y0 =
      length(element.attrs.y) ?? numbersOf(element.attrs.y ?? '')[0] ?? 0;
    const first = kept[0];
    const start = {
      x: first.x ?? x0,
      y: first.y ?? y0 + (first === lines[0] ? 0 : first.dy),
    };
    const second = kept[1];
    const spacing = second
      ? (second.y !== null ? second.y - start.y : second.dy) || size * 1.2
      : size * 1.2;
    const anchorOf = (value: string | undefined) =>
      value === 'middle' ? 'middle' : value === 'end' ? 'end' : 'start';
    const at = affinePoint(context.matrix, start);
    const scale = (turned.sx + turned.sy) / 2;
    const weight = weightOf(style['font-weight']);
    this.add(
      group,
      {
        type: 'text',
        name: name || 'Text',
        text: kept.map((line) => line.text).join('\n'),
        x: at.x,
        y: at.y,
        angle: turned.rotation,
        size: size * scale,
        lineHeight: Math.abs(spacing) * scale,
        anchor: anchorOf(style['text-anchor']),
        family: style['font-family'] ?? 'sans-serif',
        weight,
        italic: /^(italic|oblique)/.test(style['font-style'] ?? ''),
        color:
          paintColor(fill) === 'transparent' ? '#000000' : paintColor(fill),
        opacity: context.opacity * fill.opacity,
      },
      context,
    );
  }
}

const KNOWN = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'image',
  'use',
  'tspan',
]);

const LABELS: Record<string, string> = {
  rect: 'Rectangle',
  circle: 'Ellipse',
  ellipse: 'Ellipse',
  line: 'Line',
  polyline: 'Path',
  polygon: 'Polygon',
  path: 'Path',
};

const clamp01 = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;

function weightOf(value: string | undefined): number {
  if (!value || value === 'normal') return 400;
  if (value === 'bold' || value === 'bolder') return 700;
  const n = Number(value);
  return Number.isFinite(n) ? n : 400;
}

/** The bounds of what parts draw, in the drawing's pixels; null when they draw nothing. */
export function partsBounds(parts: readonly SvgPart[]): Bounds | null {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  const take = (b: Bounds) => {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  };
  const visit = (items: readonly SvgPart[]) => {
    for (const item of items) {
      if (item.type === 'group') visit(item.items);
      else if (item.type === 'path' || item.type === 'shape') {
        const b = boundsOf(item.path);
        const half = item.stroke ? item.strokeWidth / 2 : 0;
        take({
          x: b.x - half,
          y: b.y - half,
          width: b.width + half * 2,
          height: b.height + half * 2,
        });
      } else if (item.type === 'image') {
        take({
          x: item.box.cx - item.box.width / 2,
          y: item.box.cy - item.box.height / 2,
          width: item.box.width,
          height: item.box.height,
        });
      } else {
        // Text: about as wide as its letters, a size tall above its baseline.
        const wide = item.size * 0.6 * item.text.length;
        const left =
          item.anchor === 'middle'
            ? item.x - wide / 2
            : item.anchor === 'end'
              ? item.x - wide
              : item.x;
        take({
          x: left,
          y: item.y - item.size,
          width: wide,
          height: item.size,
        });
      }
    }
  };
  visit(parts);
  return Number.isFinite(x0)
    ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    : null;
}

/** The first color parts are drawn in. */
function firstColor(parts: readonly SvgPart[]): string | null {
  for (const item of parts) {
    if (item.type === 'group') {
      const inner = firstColor(item.items);
      if (inner) return inner;
    } else if (item.type === 'text') return item.color;
    else if (item.type === 'path' || item.type === 'shape') {
      const paint = item.fill ?? item.stroke;
      if (paint) return paintColor(paint);
    }
  }
  return null;
}

/** A paint's one color: its own, a gradient's start, a pattern's first. */
export function paintColor(paint: SvgPaint): string {
  return paint.kind === 'color' || paint.kind === 'pattern'
    ? paint.color
    : paint.from;
}

function boundsOf(path: PathData): Bounds {
  const xs = path.flatMap((subpath) => subpath.points.map((point) => point.x));
  const ys = path.flatMap((subpath) => subpath.points.map((point) => point.y));
  if (!xs.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** A rectangle through a matrix as a box; null when the matrix skews it. */
function boxOf(
  matrix: Affine,
  x: number,
  y: number,
  w: number,
  h: number,
): SvgBox | null {
  const turned = decomposeAffine(matrix);
  if (!turned || w <= 0 || h <= 0) return null;
  const centre = affinePoint(matrix, { x: x + w / 2, y: y + h / 2 });
  return {
    cx: centre.x,
    cy: centre.y,
    width: w * turned.sx,
    height: h * turned.sy,
    angle: turned.rotation,
  };
}

/** How an `<svg>`'s viewBox maps onto its width and height (preserveAspectRatio). */
function viewBoxMatrix(
  element: XmlElement,
  width: number,
  height: number,
): Affine {
  const box = numbersOf(element.attrs.viewBox ?? '');
  if (box.length !== 4 || box[2] <= 0 || box[3] <= 0 || !width || !height) {
    return IDENTITY_AFFINE;
  }
  const [vx, vy, vw, vh] = box;
  const [align = 'xMidYMid', fit = 'meet'] = (
    element.attrs.preserveAspectRatio ?? 'xMidYMid meet'
  )
    .trim()
    .split(/\s+/);
  if (align === 'none') {
    return [
      width / vw,
      0,
      0,
      height / vh,
      -vx * (width / vw),
      -vy * (height / vh),
    ];
  }
  const scale =
    fit === 'slice'
      ? Math.max(width / vw, height / vh)
      : Math.min(width / vw, height / vh);
  const extraX = width - vw * scale;
  const extraY = height - vh * scale;
  const fx = align.includes('xMin') ? 0 : align.includes('xMax') ? 1 : 0.5;
  const fy = align.includes('YMin') ? 0 : align.includes('YMax') ? 1 : 0.5;
  return [
    scale,
    0,
    0,
    scale,
    -vx * scale + extraX * fx,
    -vy * scale + extraY * fy,
  ];
}

/**
 * An SVG file's drawing: its size from width and height (or the viewBox),
 * and its items in groups: each top-level `<g>` one group, the items
 * between them together, at most `maxItems` (more are left out and named
 * in `skipped`). Throws when it is not an SVG file.
 */
export function readSvg(
  text: string,
  { maxItems = MAX_SVG_ITEMS }: { maxItems?: number } = {},
): SvgDrawing {
  const root = parseXml(text);
  if (root.name !== 'svg') throw new Error('Not an SVG file: it has no <svg>.');
  const box = numbersOf(root.attrs.viewBox ?? '');
  const hasBox = box.length === 4 && box[2] > 0 && box[3] > 0;
  const width =
    length(root.attrs.width, hasBox ? box[2] : 300) ?? (hasBox ? box[2] : 300);
  const height =
    length(root.attrs.height, hasBox ? box[3] : 150) ?? (hasBox ? box[3] : 150);
  const reader = new Reader(root, maxItems);
  const top: Context = {
    matrix: viewBoxMatrix(root, width, height),
    style: reader.styleOf(root, {}),
    opacity: 1,
  };
  let loose: SvgGroup | null = null;
  for (const child of root.children) {
    if (typeof child === 'string' || NOT_DRAWN.has(child.name)) continue;
    if (child.name === 'g') {
      loose = null;
      const name =
        child.attrs['inkscape:label'] ??
        child.attrs['data-name'] ??
        child.attrs.id ??
        '';
      const own = clamp01(
        Number.parseFloat(reader.styleOf(child, top.style).opacity ?? '1'),
      );
      const group: SvgGroup = { name, opacity: own, items: [] };
      reader.walk(child, top, group, false);
      if (group.items.length) reader.groups.push(group);
      continue;
    }
    if (!loose) {
      loose = { name: '', opacity: 1, items: [] };
      reader.groups.push(loose);
    }
    reader.walk(child, top, loose);
  }
  const groups = reader.groups.filter((group) => group.items.length);
  const skipped = [...reader.skipped];
  if (reader.extra) skipped.push(`shapes past the first ${maxItems}`);
  return { width, height, groups, skipped };
}
