import {
  type Between,
  boxToImage,
  type ColorStop,
  colorAt,
  type FormValues,
  gradientStops,
  isCanvasBlend,
  MAX_APPEARANCE_DASHES,
  mapPath,
  noiseGradientValues,
  normalizeAppearance,
  PATTERNS,
  type PatternLook,
  type Placement,
  resolveEntry,
  type Size,
} from '@photo/engine';
import type { Step } from '../document';
import { withinRange } from '../prop-range';
import { outlineOf } from '../vector/paths';
import {
  blendFromPsd,
  blendToPsd,
  colorFromPsd,
  type PsdLayer,
  type PsdUnits,
  type PsdVectorContent,
} from './psd';
import {
  gradientFromPsd,
  gradientToPsd,
  layFromPsd,
  layToPsd,
} from './psd-gradient';
import { fillRuleOfPsd } from './psd-paths';
import type {
  PatternLies,
  PatternToPsd,
  PsdPatternsHeld,
  PsdPatternUse,
} from './psd-pattern';
import { noiseGradientFromPsd } from './psd-style';

/*
 * A Photoshop shape layer (a fill, and maybe an outline, in the shape of
 * its vector mask) as a path layer here, so it stays a shape: its fill a
 * color or a gradient (linear, radial, or noise), its outline's width,
 * color, ends, corners, alignment and dashes. A fill layer (a fill with no
 * shape) is a Fill layer for a color, and for a gradient a path over the
 * whole picture filled the same way, as for a pattern the file holds. One
 * the file doesn't hold is neither: the layer comes in as its pixels. Pure.
 */

/** A pattern of the file as a layer's fill repeats it from `corner` (`layOfPattern`), its picture `image`; null for one the file doesn't hold. */
export type PatternIn = (
  use: PsdPatternUse,
  layer: PsdLayer,
  corner?: { x: number; y: number },
) => PatternLies | null;

/** Whether a layer is filled with what this import can fill with. */
const hasFill = ({ vectorFill }: PsdLayer, held: PsdPatternsHeld) =>
  !!vectorFill &&
  (vectorFill.type !== 'pattern' || held.has(vectorFill.id ?? ''));

/** Whether a layer is a shape layer this import keeps as a shape. */
export const isShapeLayer = (layer: PsdLayer, held: PsdPatternsHeld) =>
  hasFill(layer, held) &&
  !!layer.vectorMask &&
  !layer.vectorMask.disable &&
  !layer.vectorMask.invert &&
  layer.vectorMask.paths.length > 0;

/**
 * Whether a shape layer's vector mask is soft or lets through (its Density
 * and Feather): all of the picture filled then, seen through that mask. One
 * with an outline stays a shape.
 */
export const isSoftShape = (layer: PsdLayer, held: PsdPatternsHeld) =>
  isShapeLayer(layer, held) &&
  !layer.vectorStroke?.strokeEnabled &&
  ((layer.mask?.vectorMaskDensity ?? 1) < 1 ||
    (layer.mask?.vectorMaskFeather ?? 0) > 0);

/** Whether a layer is a fill layer (a fill with no shape) this import keeps as one. */
export const isFillLayer = (layer: PsdLayer, held: PsdPatternsHeld) =>
  hasFill(layer, held) &&
  (!layer.vectorMask || layer.vectorMask.paths.length === 0);

/** The whole picture as a path: a path layer's values that fill it all. */
const WHOLE = {
  path: [
    {
      closed: true,
      points: [
        { x: 0, y: 0, in: null, out: null },
        { x: 1, y: 0, in: null, out: null },
        { x: 1, y: 1, in: null, out: null },
        { x: 0, y: 1, in: null, out: null },
      ],
    },
  ],
  placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
};

/**
 * A fill layer as a layer here: a Fill layer's values for a color, a path
 * layer's (the whole picture) for a gradient or a pattern.
 */
export function fillLayerFromPsd(
  layer: PsdLayer,
  file: Size,
  patternIn: PatternIn,
): { toolId: string; values: FormValues } | null {
  const fill = layer.vectorFill;
  if (!fill) return null;
  if (fill.type === 'color') {
    return {
      toolId: 'layer:fill',
      values: { color: colorFromPsd(fill.color) },
    };
  }
  const whole = { x: 0, y: 0, ...file };
  // A mask that hides all but a part: the gradient runs over that part.
  const { mask } = layer;
  const { left = 0, top = 0, right = 0, bottom = 0 } = mask ?? {};
  const masked =
    mask &&
    !mask.disabled &&
    !mask.defaultColor &&
    right > left &&
    bottom > top &&
    fill.type !== 'pattern' &&
    fill.align !== false;
  const box = masked
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : whole;
  return {
    toolId: 'layer:path',
    values: {
      ...WHOLE,
      fillRule: 'nonzero',
      strokeWidth: 0,
      ...fillOf(layer, fill, patternIn, box, whole),
    },
  };
}

type Box = { x: number; y: number; width: number; height: number };

const round = (n: number, places = 2) =>
  Math.round(n * 10 ** places) / 10 ** places;

/** A gradient's or a color's fill values (`fill…`) over `box` (pixels), for what fills `on`. */
function fillOf(
  layer: PsdLayer,
  content: PsdVectorContent,
  patternIn: PatternIn,
  box: Box,
  on = box,
): FormValues {
  if (content.type === 'color') {
    return {
      fillStyle: 'solid',
      fill: colorFromPsd(content.color),
    };
  }
  if (content.type === 'pattern') {
    const lies = patternIn(content, layer, on);
    return lies
      ? {
          fillStyle: 'pattern',
          fillPattern: 'image',
          fillPatternImage: lies.image,
          fillPatternSize: lies.size,
          fillPatternAngle: lies.angle,
          fillPatternX: lies.x,
          fillPatternY: lies.y,
        }
      : {};
  }
  const laid = layFromPsd(content, box, true, on);
  if (content.type === 'noise') {
    return {
      ...laid,
      ...noiseGradientValues(noiseGradientFromPsd(content), 'fillGradient'),
    };
  }
  const { from, to, stops, between } = gradientFromPsd(
    content,
    content.interpolationMethod,
    content.reverse,
  );
  return {
    ...laid,
    fill: from,
    fillEnd: to,
    fillStops: stops,
    fillBetween: between,
  };
}

/** A length of the file in pixels: points at the outline's resolution. */
const pixelsOf = (units: PsdUnits | undefined, resolution = 72) =>
  !units
    ? 0
    : units.units === 'Points'
      ? (units.value * resolution) / 72
      : units.value;

/**
 * A shape layer's fill and outline as a path layer's values (all but its
 * path and placement), lengths as % of the file's shorter side; `box`:
 * where its path is, in pixels.
 */
export function shapeValues(
  layer: PsdLayer,
  file: Size,
  box: Box,
  skip: (phrase: string) => void,
  patternIn: PatternIn,
): FormValues {
  const stroke = layer.vectorStroke;
  const fill = layer.vectorFill;
  const values: FormValues = {
    fillRule: fillRuleOfPsd(layer.vectorMask?.paths ?? []),
    ...(fill && stroke?.fillEnabled !== false
      ? fillOf(
          layer,
          fill,
          patternIn,
          fill.type !== 'pattern' && 'align' in fill && fill.align === false
            ? { x: 0, y: 0, ...file }
            : box,
          box,
        )
      : { fillStyle: 'solid', fill: 'transparent' }),
    strokeWidth: 0,
  };
  // Photoshop draws none round a shape that begins as the whole picture.
  const first = layer.vectorMask?.paths[0]?.operation;
  const whole = first === 'subtract' || first === 'intersect';
  if (!stroke?.strokeEnabled || whole) return values;
  return { ...values, ...outlineFromPsd(stroke, file, box, skip) };
}

const one = <T extends string>(
  value: string | undefined,
  of: readonly T[],
): T | null => of.find((each) => each === value) ?? null;

/** A color without how much it shows. */
const solidOf = (color: string) =>
  color === 'transparent' ? '#000000' : color.slice(0, 7);

/**
 * A shape layer's outline: the layer's own, or, one that shows through,
 * blends by itself, has more dashes than that keeps or goes round a
 * middle, a stroke of its appearance.
 */
function outlineFromPsd(
  stroke: NonNullable<PsdLayer['vectorStroke']>,
  file: Size,
  box: Box,
  skip: (phrase: string) => void,
): FormValues {
  const short = Math.min(file.width, file.height) / 100;
  const px = pixelsOf(stroke.lineWidth, stroke.resolution);
  if (!(px > 0)) return {};
  const width = px / short;
  const { content } = stroke;
  const paint = paintOfOutline(content, box, skip);
  const cap = one(stroke.lineCapType, ['butt', 'round', 'square']) ?? 'butt';
  const join = one(stroke.lineJoinType, ['miter', 'round', 'bevel']) ?? 'miter';
  const align =
    one(stroke.lineAlignment, ['inside', 'center', 'outside']) ?? 'center';
  const limit = stroke.miterLimit ? { miterLimit: stroke.miterLimit } : {};
  // Dashes and gaps are in widths of the outline; an odd list goes round twice.
  const said = (stroke.lineDashSet ?? []).map((each) => each.value * width);
  const dashes = said.length % 2 ? [...said, ...said] : said;
  const opacity = round((stroke.opacity ?? 1) * 100);
  const blend = blendFromPsd(stroke.blendMode) ?? 'source-over';
  if (
    opacity < 100 ||
    blend !== 'source-over' ||
    dashes.length > MAX_APPEARANCE_DASHES ||
    paint.type === 'radial'
  ) {
    if (dashes.length > MAX_APPEARANCE_DASHES) {
      skip('dash patterns longer than three dashes');
    }
    const plain = gradientStops(
      paint.from,
      paint.stops,
      paint.to,
      paint.between,
    );
    return {
      appearance: normalizeAppearance([
        {
          type: 'stroke',
          paint: paint.type,
          color: paint.from,
          ...(paint.type !== 'color' && {
            end: paint.to,
            stops: plain.map(({ at, color }) => ({
              at: round(at * 100),
              color,
            })),
            angle: paint.angle,
          }),
          opacity,
          ...(isCanvasBlend(blend) && { blend }),
          width: round(width, 4),
          align,
          cap,
          join,
          ...limit,
          ...(dashes.length && {
            dash: 'custom',
            dashes: dashes
              .slice(0, MAX_APPEARANCE_DASHES)
              .map((each) => round(each, 4)),
          }),
        },
      ]),
    };
  }
  const values: FormValues = {
    strokeWidth: round(withinRange('shape', 'strokeWidth', width), 4),
    stroke: paint.from,
    cap,
    join,
    strokeAlign: align,
    ...limit,
    ...(paint.type === 'linear' && {
      strokeGradient: 'within',
      strokeGradientEnd: paint.to,
      strokeGradientStops: paint.stops,
      strokeGradientAngle: paint.angle,
      strokeGradientBetween: paint.between,
    }),
  };
  if (!dashes.length) return values;
  values.dash = 'custom';
  for (let k = 0; k < 3; k++) {
    for (const [key, at] of [
      ['dash', k * 2],
      ['gap', k * 2 + 1],
    ] as const) {
      values[`${key}${k + 1}`] = round(
        withinRange('shape', `${key}${k + 1}`, dashes[at] ?? 0),
        4,
      );
    }
  }
  return values;
}

type OutlinePaint = {
  type: 'color' | 'linear' | 'radial';
  from: string;
  to: string;
  stops: ColorStop[];
  angle: number;
  between: Between;
};

/** What an outline is painted with, its gradient laid over the shape's own box however wide the outline is. */
function paintOfOutline(
  content: PsdVectorContent | undefined,
  box: Box,
  skip: (phrase: string) => void,
): OutlinePaint {
  const flat = (color: string): OutlinePaint => ({
    type: 'color',
    from: color,
    to: color,
    stops: [],
    angle: 0,
    between: 'plain',
  });
  if (!content) return flat('#000000');
  if (content.type === 'color') return flat(colorFromPsd(content.color));
  if (content.type !== 'solid') {
    skip('shape outlines in a pattern or noise (as a color)');
    return flat('#000000');
  }
  const { from, to, stops, between } = gradientFromPsd(
    content,
    content.interpolationMethod,
    content.reverse,
  );
  const all = [{ at: 0, color: from }, ...stops, { at: 100, color: to }];
  const style = content.style ?? 'linear';
  if (style === 'radial') {
    // Ours reaches the box's sides; the file's is a circle out to them.
    return {
      type: 'radial',
      from: solidOf(from),
      to: solidOf(to),
      stops: all,
      angle: 0,
      between,
    };
  }
  if (style !== 'linear' && style !== 'reflected') {
    skip('shape outlines in an angle or diamond gradient (as linear)');
  }
  const laid = layFromPsd({ ...content, style: 'linear' }, box, false);
  const [start, end] = [Number(laid.fillFrom), Number(laid.fillTo)];
  const place = (at: number) => round(start + ((end - start) * at) / 100, 3);
  const along =
    style === 'reflected'
      ? [
          ...[...all]
            .reverse()
            .map(({ at, color }) => ({ at: 50 - at / 2, color })),
          ...all.slice(1).map(({ at, color }) => ({ at: 50 + at / 2, color })),
        ]
      : all;
  const placed = along.map(({ at, color }) => ({ at: place(at), color }));
  // Its ends where ours are, and whole: only those between are kept.
  const ends = [placed[0], placed[placed.length - 1]];
  const whole =
    ends[0].at === 0 &&
    ends[1].at === 100 &&
    ends.every(({ color }) => color.length === 7);
  return {
    type: 'linear',
    from: solidOf(placed[0].color),
    to: solidOf(placed[placed.length - 1].color),
    stops: whole ? placed.slice(1, -1) : within(placed),
    angle: Number(laid.fillAngle),
    between,
  };
}

/** Stops of a gradient that runs past 0–100: those inside, and its colors where it is cut. */
function within(stops: readonly ColorStop[]): ColorStop[] {
  const colors = stops.map(({ at, color }) => ({ at: at / 100, color }));
  const inside = stops.filter(({ at }) => at >= 0 && at <= 100);
  return [
    ...(stops[0].at < 0 ? [{ at: 0, color: colorAt(colors, 0) }] : []),
    ...inside,
    ...(stops[stops.length - 1].at > 100
      ? [{ at: 100, color: colorAt(colors, 1) }]
      : []),
  ];
}

/* Back to the file */

/** A shape layer's vector data, as ag-psd writes it. */
export type PsdShape = {
  /** Where its pattern starts, as it moves with the layer. */
  referencePoint?: { x: number; y: number };
  vectorMask?: {
    paths: {
      open: boolean;
      operation: 'combine';
      fillRule: 'even-odd' | 'non-zero';
      knots: { linked: boolean; points: number[] }[];
    }[];
  };
  vectorFill: PsdVectorContent;
  vectorStroke?: NonNullable<PsdLayer['vectorStroke']>;
};

/** What a plain shape or path doesn't have: none of these is set. */
const PLAIN: Record<string, unknown> = {
  warp: 'none',
  threeD: 'none',
  brushType: 'none',
  widthProfile: 'uniform',
  arrowStart: 'none',
  arrowEnd: 'none',
  fillGradientType: 'solid',
  mask: 'none',
};

const rgbOf = (color: string) => {
  const n = Number.parseInt(color.slice(1, 7), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

/** Whether a color shows whole (no alpha below ff). */
const opaque = (color: unknown) =>
  typeof color === 'string' &&
  /^#[0-9a-f]{6}$/i.test(color.length === 9 ? color.slice(0, 7) : color) &&
  (color.length !== 9 || color.slice(7).toLowerCase() === 'ff');

/** A clear color: what draws nothing. */
const clear = (color: unknown) =>
  color === 'transparent' ||
  (typeof color === 'string' && color.length === 9 && color.endsWith('00'));

/**
 * A shape or path layer as Photoshop's shape layer (`frame`, the size it
 * is drawn at): its outline as the vector mask, its fill and its outline.
 * Null for one Photoshop's shape layer can't say (an effect, a warp, a
 * brush, a mask of its own, a see-through color, a fill other than a
 * color, a gradient the file has or a plainly repeated pattern …): it goes
 * in as its pixels only.
 */
export function shapeToPsd(
  step: Step,
  frame: Size,
  patternToPsd: PatternToPsd,
): PsdShape | null {
  // A Fill layer of one whole color: the file's color fill layer.
  if (step.toolId === 'layer:fill') {
    const color = step.values.color;
    return (step.values.mask ?? 'none') === 'none' && opaque(color)
      ? { vectorFill: { type: 'color', color: rgbOf(String(color)) } }
      : null;
  }
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const v = outline.props;
  for (const [key, plain] of Object.entries(PLAIN)) {
    if (key in v && v[key] !== plain) return null;
  }
  if (Array.isArray(v.effects) && v.effects.length) return null;
  const outlined = outlineToPsd(v, frame, {
    width: outline.box.width * frame.width,
    height: outline.box.height * frame.height,
  });
  if (!outlined) return null;
  const filled = !clear(v.fill);
  let fill: PsdVectorContent;
  if (v.fillStyle === 'solid' || !filled) {
    if (filled && !opaque(v.fill)) return null;
    fill = { type: 'color', color: rgbOf(String(v.fill ?? '#000000')) };
  } else if (v.fillStyle === 'pattern') {
    const pattern = patternFillToPsd(v, outline.box, frame, patternToPsd);
    if (!pattern) return null;
    fill = { type: 'pattern', linked: true, ...pattern };
  } else {
    // The file's runs across the picture's own sides, whatever the box's turn.
    if (outline.box.rotation || isBent(outline.box)) return null;
    const lay = layToPsd(
      v,
      outline.box.width * frame.width,
      outline.box.height * frame.height,
    );
    if (!lay) return null;
    const { gradient, interpolationMethod } = gradientToPsd(
      gradientStops(
        String(v.fill),
        v.fillStops as Parameters<typeof gradientStops>[1],
        String(v.fillEnd),
      ),
      String(v.fillBetween ?? 'plain'),
    );
    fill = { ...gradient, ...lay, interpolationMethod };
  }
  const toFrame = (point: { x: number; y: number }) => {
    const at = boxToImage(point, outline.box, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const path = mapPath(outline.path, toFrame);
  // A pattern that moves with the layer starts from its corner.
  const corner = fill.type === 'pattern' ? toFrame({ x: 0, y: 0 }) : null;
  return {
    ...(corner ? { referencePoint: corner } : {}),
    vectorMask: {
      paths: path
        .filter((subpath) => subpath.points.length > 1)
        .map((subpath) => ({
          open: !subpath.closed,
          operation: 'combine',
          fillRule: outline.fillRule === 'evenodd' ? 'even-odd' : 'non-zero',
          knots: subpath.points.map((point) => {
            const into = point.in ?? point;
            const out = point.out ?? point;
            return {
              linked: !!point.in && !!point.out,
              points: [into.x, into.y, point.x, point.y, out.x, out.y],
            };
          }),
        })),
    },
    vectorFill: fill,
    vectorStroke: { ...outlined, fillEnabled: filled },
  };
}

/** Whether a box is flipped, slanted or pulled by its corners. */
const isBent = ({ flipX, flipY, skewX, skewY, corners, warp }: Placement) =>
  !!(flipX || flipY || skewX || skewY || corners || warp);

/** A pattern fill of a box turned with it, from its corner; null for one a file can't say: artwork, tiled another way than a grid without gaps, or flipped. */
function patternFillToPsd(
  v: Record<string, unknown>,
  box: Placement,
  frame: Size,
  patternToPsd: PatternToPsd,
) {
  const num = (key: string, fallback = 0) => Number(v[key] ?? fallback);
  const drawn = (PATTERNS as readonly unknown[]).includes(v.fillPattern);
  const plain =
    drawn ||
    (v.fillPattern === 'image' &&
      (v.fillPatternTile ?? 'grid') === 'grid' &&
      !num('fillPatternGapX') &&
      !num('fillPatternGapY') &&
      (v.fillPatternBackground ?? 'transparent') === 'transparent');
  if (!plain || isBent(box)) return null;
  return patternToPsd(
    {
      pattern: v.fillPattern as PatternLook['pattern'],
      image: String(v.fillPatternImage ?? ''),
      background: String(v.fillPatternBackground ?? 'transparent'),
      size: num('fillPatternSize', 5),
      angle: num('fillPatternAngle') + box.rotation,
      x: num('fillPatternX'),
      y: num('fillPatternY'),
    },
    String(v.fill),
    frame,
  );
}

/**
 * A shape's or path's outline for the file: its own, or the one stroke of
 * its appearance. Null for one the file can't say (more strokes, a fill of
 * the appearance, one moved, with effects or a width of its own …).
 */
function outlineToPsd(
  v: Record<string, unknown>,
  frame: Size,
  size: Size,
): PsdLayer['vectorStroke'] | null {
  const own = Number(v.strokeWidth ?? 0) > 0;
  const more = normalizeAppearance(v.appearance).filter((each) => !each.hidden);
  if (more.length > 1 || (more.length && own)) return null;
  const entry = more.length ? resolveEntry(more[0]) : null;
  if (
    entry &&
    (entry.type !== 'stroke' ||
      entry.x ||
      entry.y ||
      entry.behind ||
      entry.effects.length ||
      entry.profile !== 'uniform')
  ) {
    return null;
  }
  const graded = (v.strokeGradient ?? 'none') !== 'none';
  if (own && graded && v.strokeGradient !== 'within') return null;
  const outline = entry ?? {
    width: Number(v.strokeWidth ?? 0),
    paint: graded ? 'linear' : 'color',
    color: String(v.stroke ?? '#000000'),
    end: String(v.strokeGradientEnd ?? '#3366ff'),
    stops: v.strokeGradientStops as ColorStop[] | undefined,
    angle: Number(v.strokeGradientAngle ?? 0),
    dash: String(v.dash ?? 'solid'),
    dashes: [1, 2, 3].flatMap((k) => [
      Number(v[`dash${k}`] ?? 0),
      Number(v[`gap${k}`] ?? 0),
    ]),
    cap: String(v.cap ?? 'round'),
    join: String(v.join ?? 'round'),
    align: String(v.strokeAlign ?? 'center'),
    miterLimit: Number(v.miterLimit ?? 4),
    opacity: 100,
    blend: 'source-over',
  };
  const { width, paint } = outline;
  const stroked = width > 0;
  // Dashes in widths of the outline.
  let dashes: number[] = [];
  let { cap } = outline;
  if (stroked && outline.dash === 'dashed') dashes = [3, 2];
  else if (stroked && outline.dash === 'dotted') {
    dashes = [0, 2];
    cap = 'round';
  } else if (stroked && outline.dash === 'custom') {
    dashes = outline.dashes.map((each) => each / width);
    while (dashes.length > 2 && dashes.at(-1) === 0 && dashes.at(-2) === 0) {
      dashes.splice(-2);
    }
  }
  let content: PsdVectorContent;
  if (paint === 'color' || !stroked) {
    if (stroked && !opaque(outline.color)) return null;
    content = { type: 'color', color: rgbOf(outline.color) };
  } else {
    const radial = paint === 'radial';
    const lay = layToPsd(
      {
        fillStyle: radial ? 'radial' : 'gradient',
        fillAngle: outline.angle,
      },
      size.width,
      size.height,
    );
    if (!lay) return null;
    const { gradient, interpolationMethod } = gradientToPsd(
      gradientStops(outline.color, outline.stops, outline.end),
      entry ? 'plain' : String(v.strokeGradientBetween ?? 'plain'),
    );
    content = { ...gradient, ...lay, interpolationMethod };
  }
  const short = Math.min(frame.width, frame.height) / 100;
  return {
    strokeEnabled: stroked,
    lineWidth: { units: 'Pixels', value: width * short || 1 },
    miterLimit: outline.miterLimit,
    lineCapType: cap,
    lineJoinType: outline.join,
    lineAlignment: outline.align,
    lineDashSet: dashes.map((value) => ({ units: 'None', value })),
    opacity: outline.opacity / 100,
    blendMode: blendToPsd(outline.blend),
    content,
  };
}
