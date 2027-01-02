import {
  boxToImage,
  type FormValues,
  mapPath,
  noiseGradientValues,
  type Size,
} from '@photo/engine';
import type { Step } from '../document';
import { withinRange } from '../prop-range';
import { outlineOf } from '../vector/paths';
import {
  blendFromPsd,
  colorFromPsd,
  type PsdLayer,
  type PsdUnits,
  type PsdVectorContent,
} from './psd';
import { fillRuleOfPsd } from './psd-paths';
import { noiseGradientFromPsd } from './psd-style';

/*
 * A Photoshop shape layer (a fill, and maybe an outline, in the shape of
 * its vector mask) as a path layer here, so it stays a shape: its fill a
 * color or a gradient (linear, radial, or noise), its outline's width,
 * color, ends, corners, alignment and dashes. A fill layer (a fill with no
 * shape) is a Fill layer for a color, and for a gradient a path over the
 * whole picture filled the same way. A pattern fill is neither here: the
 * layer comes in as its pixels. Pure.
 */

/** Whether a layer is a shape layer this import keeps as a shape. */
export const isShapeLayer = (layer: PsdLayer) =>
  !!layer.vectorFill &&
  layer.vectorFill.type !== 'pattern' &&
  !!layer.vectorMask &&
  !layer.vectorMask.disable &&
  !layer.vectorMask.invert &&
  layer.vectorMask.paths.length > 0;

/** Whether a layer is a fill layer (a color or gradient, no shape) this import keeps as one. */
export const isFillLayer = (layer: PsdLayer) =>
  !!layer.vectorFill &&
  layer.vectorFill.type !== 'pattern' &&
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
 * layer's (the whole picture) for a gradient.
 */
export function fillLayerFromPsd(
  layer: PsdLayer,
  skip: (phrase: string) => void,
): { toolId: string; values: FormValues } | null {
  const fill = layer.vectorFill;
  if (!fill || fill.type === 'pattern') return null;
  if (fill.type === 'color') {
    return {
      toolId: 'layer:fill',
      values: { color: colorFromPsd(fill.color) },
    };
  }
  return {
    toolId: 'layer:path',
    values: {
      ...WHOLE,
      fillRule: 'nonzero',
      strokeWidth: 0,
      ...fillOf(fill, skip),
    },
  };
}

const clamp = (n: number, low: number, high: number) =>
  Math.min(high, Math.max(low, n));
const round = (n: number, places = 2) =>
  Math.round(n * 10 ** places) / 10 ** places;

/** A gradient's or a color's fill values (`fill…`); Photoshop's angles turn the other way. */
function fillOf(
  content: PsdVectorContent,
  skip: (phrase: string) => void,
): FormValues {
  if (content.type === 'color') {
    return {
      fillStyle: 'solid',
      fill: colorFromPsd(content.color),
    };
  }
  if (content.type === 'pattern') return {};
  const angle = (((360 - (content.angle ?? 90)) % 360) + 360) % 360;
  const radial = content.style === 'radial';
  if (content.style && !['linear', 'radial'].includes(content.style)) {
    skip('shape gradients other than linear and radial (as linear)');
  }
  const style = { fillStyle: radial ? 'radial' : 'gradient', fillAngle: angle };
  if (content.type === 'noise') {
    return {
      ...style,
      ...noiseGradientValues(noiseGradientFromPsd(content), 'fillGradient'),
    };
  }
  if ((content.opacityStops ?? []).some((stop) => stop.opacity < 1)) {
    skip('see-through shape gradients (solid)');
  }
  const stops = [...(content.colorStops ?? [])]
    .sort((a, b) => a.location - b.location)
    .map((stop) => ({
      at: round(clamp(stop.location, 0, 1) * 100),
      color: colorFromPsd(stop.color),
    }));
  const ordered = content.reverse
    ? stops.map((stop) => ({ ...stop, at: round(100 - stop.at) })).reverse()
    : stops;
  const [first] = ordered;
  const last = ordered.at(-1);
  return {
    ...style,
    ...(content.interpolationMethod === 'perceptual'
      ? { fillBetween: 'even' }
      : {}),
    fill: first?.color ?? '#000000',
    fillEnd: last?.color ?? '#ffffff',
    // Every stop where they aren't just the two ends.
    fillStops:
      ordered.length > 2 || (first?.at ?? 0) > 0 || (last?.at ?? 100) < 100
        ? ordered
        : [],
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
 * path and placement), lengths as % of the file's shorter side.
 */
export function shapeValues(
  layer: PsdLayer,
  file: Size,
  skip: (phrase: string) => void,
): FormValues {
  const stroke = layer.vectorStroke;
  const fill = layer.vectorFill;
  const values: FormValues = {
    fillRule: fillRuleOfPsd(layer.vectorMask?.paths ?? []),
    ...(fill && stroke?.fillEnabled !== false
      ? fillOf(fill, skip)
      : { fillStyle: 'solid', fill: '#00000000' }),
    strokeWidth: 0,
  };
  if (!stroke?.strokeEnabled) return values;
  const short = Math.min(file.width, file.height) / 100;
  const width = pixelsOf(stroke.lineWidth, stroke.resolution) / short;
  if (!(width > 0)) return values;
  const content = stroke.content;
  let color = '#000000';
  if (content?.type === 'color') {
    color = colorFromPsd(content.color);
  } else if (content) {
    skip('shape outlines in a gradient or pattern (as a color)');
    if (content.type === 'solid') {
      color = colorFromPsd(content.colorStops?.[0]?.color);
    }
  }
  if ((stroke.opacity ?? 1) < 1) skip('see-through shape outlines (as solid)');
  if ((blendFromPsd(stroke.blendMode) ?? 'source-over') !== 'source-over') {
    skip('shape outlines’ own blend modes (as Normal)');
  }
  Object.assign(values, {
    strokeWidth: round(withinRange('shape', 'strokeWidth', width), 4),
    stroke: color,
    cap: ['butt', 'round', 'square'].includes(stroke.lineCapType ?? '')
      ? stroke.lineCapType
      : 'butt',
    join: ['miter', 'round', 'bevel'].includes(stroke.lineJoinType ?? '')
      ? stroke.lineJoinType
      : 'miter',
    strokeAlign: ['inside', 'center', 'outside'].includes(
      stroke.lineAlignment ?? '',
    )
      ? stroke.lineAlignment
      : 'center',
    ...(stroke.miterLimit ? { miterLimit: stroke.miterLimit } : {}),
  });
  // Dashes and gaps are in widths of the outline; up to three pairs here.
  const dashes = (stroke.lineDashSet ?? []).map((each) => each.value);
  if (dashes.length) {
    if (dashes.length > 6) skip('dash patterns longer than three dashes');
    values.dash = 'custom';
    for (let k = 0; k < 3; k++) {
      values[`dash${k + 1}`] = round(
        withinRange('shape', `dash${k + 1}`, (dashes[k * 2] ?? 0) * width),
        4,
      );
      values[`gap${k + 1}`] = round(
        withinRange(
          'shape',
          `gap${k + 1}`,
          (dashes[k * 2 + 1] ?? dashes[k * 2] ?? 0) * width,
        ),
        4,
      );
    }
  }
  return values;
}

/* Back to the file */

/** A shape layer's vector data, as ag-psd writes it. */
export type PsdShape = {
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
  strokeGradient: 'none',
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
  typeof color === 'string' && color.length === 9 && color.endsWith('00');

/**
 * A shape or path layer as Photoshop's shape layer (`frame`, the size it
 * is drawn at): its outline as the vector mask, its fill and its outline.
 * Null for one Photoshop's shape layer can't say (an effect, a warp, a
 * brush, a mask of its own, a see-through color, a fill other than a color
 * or a linear or plain radial gradient …): it goes in as its pixels only.
 */
export function shapeToPsd(step: Step, frame: Size): PsdShape | null {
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
  if (
    (Array.isArray(v.effects) && v.effects.length) ||
    (Array.isArray(v.appearance) && v.appearance.length)
  ) {
    return null;
  }
  // A radial gradient as Photoshop draws one: from the middle.
  const centred =
    (v.fillCenterX ?? 50) === 50 &&
    (v.fillCenterY ?? 50) === 50 &&
    (v.fillFocusX ?? 0) === 0 &&
    (v.fillFocusY ?? 0) === 0 &&
    (v.fillRadius ?? 100) === 100;
  const filled = !clear(v.fill);
  let fill: PsdVectorContent;
  const linear = v.fillStyle === 'gradient';
  if (v.fillStyle === 'solid' || !filled) {
    if (filled && !opaque(v.fill)) return null;
    fill = { type: 'color', color: rgbOf(String(v.fill ?? '#000000')) };
  } else if (linear || (v.fillStyle === 'radial' && centred)) {
    const stops = [
      { at: 0, color: String(v.fill) },
      ...(Array.isArray(v.fillStops)
        ? (v.fillStops as { at: number; color: string }[])
        : []),
      { at: 100, color: String(v.fillEnd) },
    ].sort((a, b) => a.at - b.at);
    if (!stops.every((stop) => opaque(stop.color))) return null;
    // Photoshop's runs across the whole box: one that starts or ends
    // elsewhere has its colors there, when it is within it.
    const from = linear ? Number(v.fillFrom ?? 0) : 0;
    const to = linear ? Number(v.fillTo ?? 100) : 100;
    if (from < 0 || to > 100 || from >= to) return null;
    fill = {
      type: 'solid',
      name: 'Gradient',
      style: v.fillStyle === 'radial' ? 'radial' : 'linear',
      angle: (360 - Number(v.fillAngle ?? 90)) % 360,
      ...(v.fillBetween === 'even'
        ? { interpolationMethod: 'perceptual' as const }
        : {}),
      colorStops: stops.map((stop) => ({
        color: rgbOf(stop.color),
        location: (from + (stop.at * (to - from)) / 100) / 100,
        midpoint: 50,
      })),
      opacityStops: [
        { opacity: 1, location: 0, midpoint: 50 },
        { opacity: 1, location: 1, midpoint: 50 },
      ],
    };
  } else {
    return null;
  }
  const short = Math.min(frame.width, frame.height) / 100;
  const width = Number(v.strokeWidth ?? 0);
  const stroked = width > 0;
  if (stroked && !opaque(v.stroke)) return null;
  // Dashes in widths of the outline.
  let dashes: number[] = [];
  let cap = String(v.cap ?? 'round');
  if (stroked && v.dash === 'dashed') dashes = [3, 2];
  else if (stroked && v.dash === 'dotted') {
    dashes = [0, 2];
    cap = 'round';
  } else if (stroked && v.dash === 'custom') {
    dashes = [1, 2, 3].flatMap((k) => [
      Number(v[`dash${k}`] ?? 0) / width,
      Number(v[`gap${k}`] ?? 0) / width,
    ]);
    while (dashes.length > 2 && dashes.at(-1) === 0 && dashes.at(-2) === 0) {
      dashes.splice(-2);
    }
  }
  const toFrame = (point: { x: number; y: number }) => {
    const at = boxToImage(point, outline.box, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const path = mapPath(outline.path, toFrame);
  return {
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
    vectorStroke: {
      strokeEnabled: stroked,
      fillEnabled: filled,
      lineWidth: { units: 'Pixels', value: width * short || 1 },
      miterLimit: Number(v.miterLimit ?? 4),
      lineCapType: cap,
      lineJoinType: String(v.join ?? 'round'),
      lineAlignment: String(v.strokeAlign ?? 'center'),
      lineDashSet: dashes.map((value) => ({ units: 'None', value })),
      opacity: 1,
      content: {
        type: 'color',
        color: rgbOf(String(v.stroke ?? '#000000')),
      },
    },
  };
}
