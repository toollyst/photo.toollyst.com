import {
  type Affine,
  type Area,
  type AreaModify,
  type AreaShape,
  applyAffine,
  type Brush,
  type EdgeStroke,
  editRequest,
  type FieldPin,
  type FreeformPoint,
  fitAspect,
  getLayerSpec,
  type Heading,
  isAreaKept,
  isDistorted,
  type Laid,
  type Line,
  type LiquifyMode,
  type LivePaintMark,
  layerSchema,
  mapPath,
  materialize,
  movesPicture,
  multiplyAffine,
  type NumberProp,
  normalizeAreaShape,
  normalizeProps,
  type PathData,
  type PathXY,
  type Placement,
  type PropSchema,
  type PropSet,
  type PropSpec,
  parseAspect,
  pixelRect,
  type Rect,
  reframeMatrix,
  type SelectProp,
  type Size,
  type Stroke,
  type Symmetry,
  sameData,
  scaleAffine,
  scaleAppearance,
  scaleEffects,
  stableStringify,
  valuesOf,
  wholeValues,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { wholeAreaBox } from '../area/area-box';
import { drawnAs } from '../area/area-drawn';
import { drawnOf, type KeptPicture, picturesMoved } from '../area/area-kept';
import type { PhotoDocument, Step } from '../document';
import { type Edit, settle } from '../edit';
import { reframeComps } from '../layers/comps';
import { withGlobalLight } from '../layers/global-light';
import { maskPixels, WHOLE } from '../mask/mask-pixels';
import {
  BOARD_TOOL,
  groupChain,
  isStepOn,
  RAW_TOOL,
  stepZone,
  zoneSpans,
} from '../read';
import { canvasChange } from './canvas-change';
import { onlyScales } from './canvas-map';
import {
  boundsOf,
  type CanvasTurn,
  type Copied,
  close,
  isQuarter,
  turnedCopy,
  turnedHeading,
  turnedObject,
  turnedOnto,
  turnedPlacement,
  turnLinear,
} from './canvas-turn';
import { keepFrame } from './crop-frame';
import { laidMoved } from './laid-moved';
import { layoutMoved } from './layout-moved';

/**
 * The canvas changing size around what is on it (Canvas size, a new
 * artboard, later an AI expand): the picture the layers drew on (`from`,
 * in pixels) lands with its top left at `at` (pixels) on a picture of
 * `to`. Layers keep their places and sizes in pixels.
 */
export type Reframe = {
  from: Size;
  to: Size;
  at: { x: number; y: number };
  /**
   * Text in a fixed spot (a corner, the foot) stays in that spot of the new
   * picture, as a crop keeps a caption at its foot; else it stays where it
   * was, placed, as the canvas grows round it.
   */
  anchored?: 'follow';
  /**
   * The old picture is mirrored and turned as well, its top left then at
   * `at`: what is on it goes with it, as large in pixels as it was.
   */
  turned?: CanvasTurn;
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;

const CROP_TOOL = 'layer:crop';
const shortSide = (size: Size) => Math.min(size.width, size.height);
const longSide = (size: Size) => Math.max(size.width, size.height);

/** Whether what has level sides stays so. */
const isLevel = ({ turned }: Reframe) => !turned || isQuarter(turned);

/** From pixels of the old picture to pixels of the new. */
export const pixelMap = ({ turned, at }: Reframe): Affine => [
  ...turnLinear(turned ?? { mirror: false, degrees: 0 }),
  at.x,
  at.y,
];

/** From 0–1 units of the old picture to 0–1 units of the new. */
const unitMap = (how: Reframe): Affine =>
  [
    scaleAffine(1 / how.to.width, 1 / how.to.height),
    pixelMap(how),
    scaleAffine(how.from.width, how.from.height),
  ].reduce(multiplyAffine);

/** A point in 0–1 units of the old picture, in 0–1 units of the new. */
function point(how: Reframe, x: number, y: number): { x: number; y: number } {
  if (how.turned) {
    const [px, py] = applyAffine(unitMap(how), x, y);
    return { x: close(px), y: close(py) };
  }
  return {
    x: round((x * how.from.width + how.at.x) / how.to.width),
    y: round((y * how.from.height + how.at.y) / how.to.height),
  };
}

/**
 * A box with level sides once the picture under it is turned: by quarters,
 * the very box; by any other angle, as large as it was, its middle where
 * that went.
 */
function turnedBox(how: Reframe, { x, y, width, height }: Rect): Rect {
  const { from, to } = how;
  if (isLevel(how)) {
    const made = boundsOf({ x, y, width, height }, unitMap(how));
    return {
      x: close(made.x),
      y: close(made.y),
      width: close(made.width),
      height: close(made.height),
    };
  }
  const middle = applyAffine(unitMap(how), x + width / 2, y + height / 2);
  const across = (width * from.width) / to.width;
  const down = (height * from.height) / to.height;
  return {
    x: close(middle[0] - across / 2),
    y: close(middle[1] - down / 2),
    width: close(across),
    height: close(down),
  };
}

/** A box that leans, where the picture under it went: `reads`, what is in it stays readable. */
function placed(how: Reframe, value: Placement, reads?: boolean): Placement {
  const { from, to, turned } = how;
  if (!turned) return box(how, value);
  const [x, y] = applyAffine(
    pixelMap(how),
    (value.x + value.width / 2) * from.width,
    (value.y + value.height / 2) * from.height,
  );
  return turnedPlacement(value, turned, { from, to, middle: { x, y } }, reads);
}

/** A box in 0–1 units of the old picture, in 0–1 units of the new, with whatever else it holds. */
function box<B extends Rect>(how: Reframe, value: B): B {
  if (how.turned) return { ...value, ...turnedBox(how, value) };
  const { from, to, at } = how;
  // To a millionth of a pixel, not of the picture: a box on whole pixels
  // stays on them, with no faint column beside it.
  return {
    ...value,
    x: close((value.x * from.width + at.x) / to.width),
    y: close((value.y * from.height + at.y) / to.height),
    width: close((value.width * from.width) / to.width),
    height: close((value.height * from.height) / to.height),
  };
}

/**
 * A transform of the whole picture after the canvas changes size: the
 * same move in pixels, so what it draws stays where it was. Its size in
 * 0–1 units stays (the picture it maps grew as the canvas did); an
 * untouched one stays the whole frame.
 */
function frameBox(how: Reframe, value: Placement): Placement {
  const shift = (
    old: number,
    size: number,
    from: number,
    to: number,
    at: number,
  ) => round((old * from) / to + (at / to) * (1 - size));
  return {
    ...value,
    x: shift(value.x, value.width, how.from.width, how.to.width, how.at.x),
    y: shift(value.y, value.height, how.from.height, how.to.height, how.at.y),
  };
}

/** How much a length given as a share of `side` grows (or shrinks) as a number. */
function lengthScale(how: Reframe, side: 'short' | 'long' | 'width') {
  const measure =
    side === 'short' ? shortSide : side === 'long' ? longSide : null;
  return measure
    ? measure(how.from) / measure(how.to)
    : how.from.width / how.to.width;
}

/** A number after the canvas changes around it: a length, a direction, a side. Places and ways are pairs (`reframePairs`). */
function reframeNumber(
  { of, heading, handed, min, max }: NumberProp,
  value: number,
  how: Reframe,
  props: Readonly<Record<string, unknown>>,
): number {
  const { turned } = how;
  if (heading && turned) {
    const written = typeof heading === 'function' ? heading(props) : heading;
    return turnedHeading(value, written, turned, { min, max });
  }
  const length = of ? round(value * lengthScale(how, of)) : value;
  return handed && turned?.mirror && length ? -length : length;
}

/** The option that points where one did, once the picture is turned; itself when none does. */
function turnedWay(
  compass: NonNullable<SelectProp['compass']>,
  value: unknown,
  { mirror, degrees }: CanvasTurn,
): unknown {
  const at = compass.indexOf(value as string);
  if (at < 0 || degrees % 90) return value;
  const seen = mirror && at % 2 === 0 ? 2 - at : at;
  return compass[(seen + degrees / 90) % 4] ?? value;
}

/**
 * The places on the picture, and the ways over it, that a layer holds in
 * pairs of numbers: how far across, and how far down.
 */
function reframePairs(
  schema: PropSchema,
  props: Readonly<Record<string, unknown>>,
  how: Reframe,
  set: (key: string, value: unknown) => void,
) {
  for (const [key, prop] of Object.entries(schema)) {
    if (prop.type !== 'number') continue;
    const down = prop.across?.down ?? prop.shift?.down;
    if (!down) continue;
    if (prop.visible && !prop.visible(props)) continue;
    const [x, y] = [Number(props[key]), Number(props[down])];
    if (prop.across) {
      const moved = point(how, x / 100, y / 100);
      set(key, close(moved.x * 100));
      set(down, close(moved.y * 100));
    } else {
      const [a, b, c, d] = pixelMap(how);
      // A share of what is drawn is of its own sides, which turn with it.
      const scale = prop.of ? lengthScale(how, prop.of) : 1;
      set(key, close((a * x + c * y) * scale));
      set(down, close((b * x + d * y) * scale));
    }
  }
}

/**
 * A prop's value after the canvas changes size around it: places and
 * sizes in units of the picture (boxes, frames, points, strokes, vector
 * masks, lengths in % of a side) keep their pixels. Anything else (colors,
 * a path in its own box) stays.
 */
export function reframeValue(
  spec: PropSpec,
  value: unknown,
  how: Reframe,
  /** The layer's other values, for what depends on them. */
  props: Readonly<Record<string, unknown>> = {},
): unknown {
  switch (spec.type) {
    case 'number':
      return typeof value === 'number'
        ? reframeNumber(spec, value, how, props)
        : value;
    case 'select':
      return spec.compass && how.turned
        ? turnedWay(spec.compass, value, how.turned)
        : value;
    case 'rect':
      return spec.elsewhere ? value : box(how, value as Rect);
    case 'transform':
      return spec.frame && !how.turned
        ? frameBox(how, value as Placement)
        : placed(how, value as Placement, spec.reads);
    case 'line': {
      const line = value as Line;
      const start = point(how, line.x1, line.y1);
      const end = point(how, line.x2, line.y2);
      return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }
    case 'strokes': {
      if (spec.inBox) return value;
      const from = spec.copiesFrom && props[spec.copiesFrom];
      return brushed(
        value as Stroke[],
        how,
        Array.isArray(from) && from.length > 0,
      );
    }
    case 'area':
      return value ? reframeArea(value as Area, how) : value;
    case 'appearance':
      // Widths and moves in % of the shorter side; a text's are of its size.
      return spec.of
        ? scaleAppearance(value, lengthScale(how, spec.of))
        : value;
    case 'sets':
      return (value as PropSet[]).map((item) => {
        const schema = spec.of[item.of]?.props;
        if (!schema) return item;
        const all = {
          ...normalizeProps(schema, item.values),
          [item.of]: true,
        };
        const moved = { ...item.values };
        for (const [key, prop] of Object.entries(schema)) {
          if (prop.visible && !prop.visible(all)) continue;
          const next = reframeValue(prop, all[key], how, all);
          if (next !== all[key]) moved[key] = next;
        }
        return { ...item, values: moved };
      });
    case 'effects':
      // Live effects' lengths are % of the shorter side.
      return scaleEffects(value, lengthScale(how, 'short'));
    case 'path':
      return spec.whole
        ? mapPath(value as PathData, (p: PathXY) => point(how, p.x, p.y))
        : value;
    case 'paints': {
      // Points in the layer's box; an edge's width in % of the shorter side.
      if (!spec.edges) return value;
      const scale = lengthScale(how, 'short');
      return (value as LivePaintMark[]).map((mark) =>
        mark.width === undefined
          ? mark
          : { ...mark, width: round(mark.width * scale) },
      );
    }
    case 'colorPoints': {
      if (!spec.whole) return value;
      const scale = lengthScale(how, 'short');
      return (value as FreeformPoint[]).map((each) => ({
        ...each,
        ...point(how, each.x, each.y),
        spread: round(each.spread * scale),
      }));
    }
    case 'placements':
      return (value as Placement[]).map((each) => placed(how, each, true));
    case 'pins':
      return (value as FieldPin[]).map((pin) => ({
        ...pin,
        ...point(how, pin.x, pin.y),
      }));
    case 'landmarks': {
      // x, y pairs in 0–1 of the picture, as a model found them.
      const points = value as number[];
      const moved: number[] = [];
      for (let i = 0; i + 1 < points.length; i += 2) {
        const p = point(how, points[i], points[i + 1]);
        moved.push(p.x, p.y);
      }
      return moved;
    }
    default:
      return value;
  }
}

/**
 * A step after the canvas changes size around it: every prop of its
 * layers the form shows (hidden ones are not in use), as `reframeValue`
 * says, written through the step's form where a field binds it. Text in a
 * fixed spot of the old canvas (a corner) becomes text placed where it
 * was, when it can be measured, so it stays rather than going to the new
 * canvas's corner. A smart object's box keeps its pixels by `outer` (the
 * picture it is drawn into), the part it maps by `how` (what is on it).
 */
export function reframeStep(
  step: Step,
  how: Reframe,
  outer: Reframe = how,
): Step {
  const tool = getTool(step.toolId);
  if (!tool) return step;
  let request: Step = step;
  const set = (path: string, value: unknown) => {
    request = { ...request, ...editRequest(tool, request, path, value) };
  };
  for (const layer of materialize(tool, step)) {
    const spec = getLayerSpec(layer.kind);
    if (!spec) continue;
    const props = { ...layer.props };
    const handles = spec.handles;
    const anchor = handles?.type === 'transform' ? handles.anchor : undefined;
    if (handles?.type === 'transform' && anchor && !how.anchored) {
      const fixed = props[anchor.prop] !== anchor.free;
      const where = fixed ? anchor.box(props, how.from) : null;
      if (where) {
        props[anchor.prop] = anchor.free;
        props[handles.prop] = where;
        set(`${layer.id}.${anchor.prop}`, anchor.free);
        set(`${layer.id}.${handles.prop}`, where);
      }
    }
    const schema = layerSchema(spec);
    // A smart object's transform and the part of it it maps both keep
    // their pixels; untouched, the whole picture grows with the canvas.
    const kept = new Set<string>();
    for (const prop of Object.values(schema)) {
      if (prop.type !== 'number') continue;
      const pair = prop.across ?? prop.shift;
      if (pair) kept.add(pair.down);
    }
    for (const [key, prop] of Object.entries(schema)) {
      if (prop.type === 'number' && (prop.across || prop.shift)) kept.add(key);
    }
    reframePairs(schema, props, how, (key, value) => {
      if (value !== props[key]) set(`${layer.id}.${key}`, value);
    });
    for (const [key, prop] of Object.entries(schema)) {
      if (prop.type !== 'number' || !prop.copies || !how.turned) continue;
      const { across, down } = prop.copies;
      const copied = turnedCopy(
        {
          across: Number(props[across]),
          down: Number(props[down]),
          angle: Number(props[key]),
        },
        how.turned,
      );
      set(`${layer.id}.${across}`, copied.across);
      set(`${layer.id}.${down}`, copied.down);
      set(`${layer.id}.${key}`, copied.angle);
      kept.add(across).add(down).add(key);
    }
    const mask = maskAfter(props, how);
    if (mask) {
      for (const key of MASKED) kept.add(key);
      for (const [key, value] of Object.entries(mask)) {
        set(`${layer.id}.${key}`, value);
      }
    }
    for (const [key, prop] of Object.entries(schema)) {
      if (prop.type !== 'transform' || !prop.frame || !prop.source) continue;
      kept.add(key).add(prop.source);
      const placement = props[key] as Placement;
      const source = props[prop.source] as Rect;
      if (!movesPicture(placement, source)) continue;
      if (props.laid) {
        const next = laidMoved(
          { laid: props.laid as Laid, source },
          (x, y) => point(outer, x, y),
          how.turned,
          { from: outer.from, to: outer.to, within: pixelMap(how) },
        );
        if (next.placement) {
          for (const [name, value] of Object.entries(next)) {
            kept.add(name);
            set(`${layer.id}.${name}`, value);
          }
          continue;
        }
      }
      const made =
        outer.turned &&
        turnedObject({ placement, source }, outer.turned, {
          from: outer.from,
          to: outer.to,
          canvas: pixelMap(outer),
          within: pixelMap(how),
        });
      set(`${layer.id}.${key}`, made?.placement ?? placed(outer, placement));
      set(`${layer.id}.${prop.source}`, made?.source ?? box(how, source));
    }
    for (const [key, prop] of Object.entries(schema)) {
      if (kept.has(key)) continue;
      // A length told of the layer, or where its pixels were told to lie, is one no form shows.
      const told =
        prop.told &&
        (prop.type === 'number' ||
          (prop.type === 'transform' &&
            stableStringify(props[key]) !== stableStringify(prop.default)));
      if (!told && prop.visible && !prop.visible(props)) continue;
      const next = reframeValue(prop, props[key], how, props);
      if (stableStringify(next) !== stableStringify(props[key])) {
        set(`${layer.id}.${key}`, next);
      }
    }
  }
  return withWhole(request, how.to);
}

/**
 * A step that moves or copies a part of the photo, with all of that part
 * kept besides when some lies off a canvas this large: a mask is drawn on
 * the canvas there is, and what was moved stays where it was put.
 */
export function withWhole(step: Step, frame: Size): Step {
  if (step.toolId !== 'layer:patch') return step;
  const { whole: _whole, wholeOf: _of, ...values } = step.values;
  const area =
    (values.mode === 'move' || values.mode === 'extend') &&
    values.mask === 'area' &&
    !values.maskInvert
      ? (values.maskSelection as Area | null)
      : null;
  const box = area && wholeAreaBox(area, frame);
  const off =
    box &&
    (box.x < 0 || box.y < 0 || box.x + box.width > 1 || box.y + box.height > 1);
  if (!off) return 'whole' in step.values ? { ...step, values } : step;
  const x = Math.floor(box.x * frame.width) - 1;
  const y = Math.floor(box.y * frame.height) - 1;
  const width = Math.ceil((box.x + box.width) * frame.width) + 1 - x;
  const height = Math.ceil((box.y + box.height) * frame.height) + 1 - y;
  const sheet = {
    area: reframeArea(area, {
      from: frame,
      to: { width, height },
      at: { x: -x, y: -y },
    }),
    box: {
      x: x / frame.width,
      y: y / frame.height,
      width: width / frame.width,
      height: height / frame.height,
    },
  };
  return { ...step, values: { ...values, ...wholeValues(values, sheet) } };
}

/** What a layer's own mask is held in. */
const MASKED = [
  'mask',
  'maskArea',
  'maskImage',
  'maskBounds',
  'maskSelection',
] as const;

/**
 * A layer's mask, when it can't go with the picture as what it is: a
 * rectangle or an ellipse that leans now, and pixels, which cover the
 * picture they were made on. It is what it was and how it moved since (an
 * area's `moved`), so back where it was it is that mask again.
 */
function maskAfter(
  props: Readonly<Record<string, unknown>>,
  how: Reframe,
): Record<string, unknown> | null {
  const { mask } = props;
  const was: AreaShape | null =
    (mask === 'rect' || mask === 'ellipse') && !isLevel(how)
      ? { kind: mask, rect: props.maskArea as Rect }
      : mask === 'pixels' && props.maskImage
        ? maskPixels(props)
        : null;
  if (was) {
    const shape = { ...moved(was, how), own: true as const };
    return { mask: 'area', maskSelection: areaOf(shape) };
  }
  const area = mask === 'area' ? (props.maskSelection as Area | null) : null;
  const [part, ...more] = area?.parts ?? [];
  if (more.length || part?.shape.kind !== 'moved' || !part.shape.own) {
    return null;
  }
  const shape = reframeShape(part.shape, how);
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
      return { mask: shape.kind, maskArea: shape.rect, maskSelection: null };
    case 'pixels':
      return {
        mask: 'pixels',
        maskImage: shape.asset,
        maskBounds: shape.bounds ?? WHOLE,
        maskSelection: null,
      };
    default:
      return { mask: 'area', maskSelection: areaOf(shape) };
  }
}

/** Brush strokes (0–1 points, sizes in % of the shorter side) on their pixels. `elsewhere`: what they copy is another photo's, whose places stay. */
function reframeStrokes<Each extends Pick<Stroke, 'size' | 'points' | 'from'>>(
  strokes: Each[],
  how: Reframe,
  elsewhere = false,
): Each[] {
  const scale = lengthScale(how, 'short');
  return strokes.map((stroke) => {
    const points: number[] = [];
    for (let i = 0; i + 1 < stroke.points.length; i += 2) {
      const moved = point(how, stroke.points[i], stroke.points[i + 1]);
      points.push(moved.x, moved.y);
    }
    return {
      ...stroke,
      size: round(stroke.size * scale),
      points,
      ...(stroke.from && !elsewhere
        ? { from: point(how, stroke.from.x, stroke.from.y) }
        : {}),
    };
  });
}

/** What a stroke is painted again across, on its pixels: as its layer's own (`paint`'s props) goes. */
function reframeSymmetry(symmetry: Symmetry, how: Reframe): Symmetry {
  const schema = getLayerSpec('paint')?.props ?? {};
  const props: Record<string, unknown> = {
    symmetry: symmetry.kind,
    symmetryX: symmetry.x * 100,
    symmetryY: symmetry.y * 100,
    symmetryAngle: symmetry.angle,
    symmetrySize: symmetry.size * 100,
  };
  const now = { ...props };
  for (const key of ['symmetry', 'symmetryAngle', 'symmetrySize']) {
    now[key] = reframeValue(schema[key], props[key], how, props);
  }
  reframePairs(schema, props, how, (key, value) => {
    now[key] = value;
  });
  return {
    ...symmetry,
    kind: now.symmetry as Symmetry['kind'],
    x: Number(now.symmetryX) / 100,
    y: Number(now.symmetryY) / 100,
    angle: Number(now.symmetryAngle),
    size: Number(now.symmetrySize) / 100,
  };
}

/** What each stroke was kept inside of, on its pixels too: the same of them all stays one. */
function keptInside(strokes: Stroke[], how: Reframe): Stroke[] {
  const made = new Map<Area, Area>();
  return strokes.map((stroke) => {
    const { within } = stroke;
    if (!within) return stroke;
    const area = made.get(within) ?? reframeArea(within, how);
    made.set(within, area);
    return { ...stroke, within: area };
  });
}

/** The same of strokes painted with a brush: its tip and what it copies go with them. */
const brushed = (
  strokes: Stroke[],
  how: Reframe,
  elsewhere = false,
): Stroke[] => {
  const { turned } = how;
  const at = keptInside(reframeStrokes(strokes, how, elsewhere), how).map(
    (stroke) =>
      stroke.symmetry
        ? { ...stroke, symmetry: reframeSymmetry(stroke.symmetry, how) }
        : stroke,
  );
  return turned
    ? at.map(({ fromTransform, ...stroke }) => ({
        ...stroke,
        ...(turned.mirror && stroke.mode
          ? { mode: MIRRORED[stroke.mode] ?? stroke.mode }
          : {}),
        ...turnedTip({ ...stroke, fromTransform }, turned, elsewhere),
      }))
    : at;
};

/** What a stroke that moves the picture does, seen in a mirror, where that is another thing. */
const MIRRORED: Partial<Record<LiquifyMode, LiquifyMode>> = {
  twirl: 'untwirl',
  untwirl: 'twirl',
  'push-left': 'push-right',
  'push-right': 'push-left',
};

/** Copied as it is. */
const STRAIGHT: Copied = { across: 100, down: 100, angle: 0 };

/** Degrees in −180–180, as brushes keep them. */
const TIP = { min: -180, max: 180 };
const LEANING: Heading = { zero: 'up', way: 'clockwise' };

/** A stroke's tip, its pattern and what it copies, turned with the picture. */
function turnedTip(
  {
    from,
    fromTransform,
    brush,
    tilt,
  }: Pick<Stroke, 'from' | 'fromTransform' | 'brush' | 'tilt'>,
  turned: CanvasTurn,
  elsewhere: boolean,
): Pick<Stroke, 'fromTransform' | 'brush' | 'tilt'> {
  const lean = (degrees: number) =>
    turnedHeading(degrees, LEANING, turned, TIP);
  // Which way a leaning pen draws the tip out.
  const drawnOut = !!brush?.tilt && !!tilt;
  // What follows the stroke turns by itself: only a mirror has it lean the
  // other way.
  const along = (degrees: number) => (turned.mirror ? -degrees : degrees);
  const lands: Copied | null = fromTransform
    ? {
        across: fromTransform.width,
        down: fromTransform.height,
        angle: fromTransform.angle,
      }
    : from && elsewhere
      ? STRAIGHT
      : null;
  const copied = lands && (elsewhere ? turnedOnto : turnedCopy)(lands, turned);
  return {
    ...(tilt ? { tilt: turnedTilt(tilt, turned) } : {}),
    ...(copied && !sameData(copied, STRAIGHT)
      ? {
          fromTransform: {
            width: copied.across,
            height: copied.down,
            angle: copied.angle,
          },
        }
      : {}),
    ...(brush
      ? {
          brush: {
            ...brush,
            ...(brush.angle || !isRound(brush)
              ? {
                  angle: (brush.follow || drawnOut ? along : lean)(
                    brush.angle ?? 0,
                  ),
                }
              : {}),
            ...(turned.mirror && brush.tip
              ? // Along its way it is the other side of the way that is seen.
                brush.follow || drawnOut
                ? { flipY: !brush.flipY }
                : { flipX: !brush.flipX }
              : {}),
            ...(brush.pattern
              ? { patternAngle: lean(brush.patternAngle ?? 0) }
              : {}),
          },
        }
      : {}),
  };
}

/** Whether a brush's tip is the same whichever way it is turned. */
const isRound = ({ roundness = 100, tip }: Brush) => roundness === 100 && !tip;

/** How a pen leaned at each point, x and y, turned with the picture. */
function turnedTilt(tilt: readonly number[], turned: CanvasTurn): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < tilt.length; i += 2) {
    const lean = Math.hypot(tilt[i], tilt[i + 1]);
    const way = (Math.atan2(tilt[i + 1], tilt[i]) * 180) / Math.PI;
    const now = turnedHeading(
      way,
      { zero: 'right', way: 'clockwise' },
      turned,
      TIP,
    );
    const at = (now * Math.PI) / 180;
    out.push(round(lean * Math.cos(at)), round(lean * Math.sin(at)));
  }
  return out;
}

/** Pixels that are whole ones but for how numbers are kept. */
const tidy = (pixels: number) => {
  const whole = Math.round(pixels);
  return Math.abs(pixels - whole) < 1e-6 ? whole : pixels;
};

/**
 * A selection's box on its pixels, not rounded: its edges are pixels' own,
 * and a share cut short falls between them. One on whole pixels stays on
 * them: the crop gone, it is the very numbers it was.
 */
const pixelBox = (how: Reframe, value: Rect): Rect => {
  const { from, to, at } = how;
  const pixels = {
    x: tidy(value.x * from.width),
    y: tidy(value.y * from.height),
    width: tidy(value.width * from.width),
    height: tidy(value.height * from.height),
  };
  if (how.turned) {
    // Round all of it once it leans: what is looked for in it is still there.
    const made = boundsOf(pixels, pixelMap(how));
    return {
      x: made.x / to.width,
      y: made.y / to.height,
      width: made.width / to.width,
      height: made.height / to.height,
    };
  }
  return {
    x: (pixels.x + at.x) / to.width,
    y: (pixels.y + at.y) / to.height,
    width: pixels.width / to.width,
    height: pixels.height / to.height,
  };
};

/**
 * Where a selection was pressed, on its pixel: as closely as it is kept, so
 * the crop gone it is the very pixel it was.
 */
const pressed = (how: Reframe, { x, y }: { x: number; y: number }) => {
  const { from, to } = how;
  const near = (n: number) => Math.round(n * 1e9) / 1e9;
  const [px, py] = applyAffine(pixelMap(how), x * from.width, y * from.height);
  return { x: near(px / to.width), y: near(py / to.height) };
};

type Moved = Extract<AreaShape, { kind: 'moved' }>;
type Pixels = Extract<AreaShape, { kind: 'pixels' }>;

const areaOf = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** A shape as it was, and how the picture under it moved since. */
const moved = (shape: AreaShape, how: Reframe): Moved => ({
  kind: 'moved',
  area: areaOf(shape),
  matrix: unitMap(how),
});

/** What a moved shape is of, when it is one that is drawn the same wherever it goes: a box, an ellipse, kept pixels, a selection moved by hand before. */
function carried({ area }: Moved) {
  const [part, ...more] = area.parts;
  if (more.length || area.feather || area.invert || area.modify?.length) {
    return null;
  }
  const shape = part?.op === 'add' ? part.shape : null;
  return shape?.kind === 'rect' ||
    shape?.kind === 'ellipse' ||
    shape?.kind === 'radial' ||
    shape?.kind === 'pixels' ||
    shape?.kind === 'moved'
    ? shape
    : null;
}

/** Numbers of a map this near are the same: far under a pixel of any picture. */
const SAME_PLACE = 1e-9;
const isNear = (a: number, b: number) => Math.abs(a - b) < SAME_PLACE;

/** A moved shape as what it is of again, once that says where it is: back where it was the very one, or level again. */
function settled(shape: Moved): AreaShape {
  const of = carried(shape);
  if (!of) return shape;
  const [a, b, c, d, e, f] = shape.matrix;
  const back =
    isNear(a, 1) &&
    isNear(b, 0) &&
    isNear(c, 0) &&
    isNear(d, 1) &&
    isNear(e, 0) &&
    isNear(f, 0);
  if (back) return of;
  const level =
    (isNear(b, 0) && isNear(c, 0)) || (isNear(a, 0) && isNear(d, 0));
  if (!level || of.kind === 'pixels' || of.kind === 'moved') return shape;
  return { ...of, rect: boundsOf(of.rect, shape.matrix) };
}

/** Kept pixels with what was looked for where it is on the picture now. */
const askedOn = (shape: Pixels, how: Reframe): Pixels =>
  shape.found ? { ...shape, found: reframeShape(shape.found, how) } : shape;

/** A selection's shape after the canvas changes size around it, on its pixels. */
function reframeShape(shape: AreaShape, how: Reframe): AreaShape {
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
      return isLevel(how)
        ? { ...shape, rect: pixelBox(how, shape.rect) }
        : moved(shape, how);
    case 'pixels':
      return moved(askedOn(shape, how), how);
    case 'lasso':
      return {
        ...shape,
        path: mapPath(shape.path, (p: PathXY) => point(how, p.x, p.y)),
      };
    case 'radial':
      return isLevel(how)
        ? { ...shape, rect: box(how, shape.rect) }
        : moved(shape, how);
    case 'paint':
    case 'quick':
      return { ...shape, strokes: brushed(shape.strokes, how) };
    case 'people':
      return shape.box ? { ...shape, box: pixelBox(how, shape.box) } : shape;
    case 'named':
      return {
        ...shape,
        boxes: shape.boxes.map((each) => ({
          ...each,
          ...(isLevel(how) ? box(how, each) : pixelBox(how, each)),
        })),
      };
    case 'object':
      if (shape.at) {
        return {
          ...shape,
          at: pressed(how, shape.at),
          rect: pixelBox(how, shape.rect),
        };
      }
      return {
        ...shape,
        rect: isLevel(how) ? box(how, shape.rect) : pixelBox(how, shape.rect),
        ...(shape.strokes ? { strokes: brushed(shape.strokes, how) } : {}),
      };
    case 'linear': {
      const a = point(how, shape.line.x1, shape.line.y1);
      const b = point(how, shape.line.x2, shape.line.y2);
      return { ...shape, line: { x1: a.x, y1: a.y, x2: b.x, y2: b.y } };
    }
    case 'color':
      return { ...shape, ...pressed(how, shape) };
    case 'area':
      return drawnAs(shape, reframeArea(shape.area, how), (drawn) =>
        reframeShape(drawn, how),
      );
    case 'moved': {
      const point = unitMap(how);
      // What it is of stays as it was; only where it went changes.
      const of = carried(shape);
      if (of) {
        const matrix = multiplyAffine(point, shape.matrix);
        const area =
          of.kind === 'pixels' && of.found
            ? areaOf(askedOn(of, how))
            : shape.area;
        return settled({ ...shape, area, matrix });
      }
      // Moved by hand (Transform selection): as it was, that move in it, so
      // what lies off the picture now is still there to move.
      if (isAreaKept(shape.area)) {
        return moved(normalizeAreaShape(shape) ?? shape, how);
      }
      // The same move in the new picture's units: through the old, moved, back.
      const matrix = reframeMatrix(shape.matrix, point).map(
        how.turned ? close : round,
      ) as typeof shape.matrix;
      return { ...shape, area: reframeArea(shape.area, how), matrix };
    }
    case 'calc':
      return {
        ...shape,
        source: reframeArea(shape.source, how),
        onto: reframeArea(shape.onto, how),
      };
    default:
      return shape;
  }
}

/**
 * The selected area after the canvas changes size around it: its shapes,
 * soft edge and the boxes changes are made within keep their pixels (a subject or a layer's shape follows
 * what it is of).
 */
export function reframeArea(area: Area, how: Reframe): Area {
  return {
    ...area,
    parts: area.parts.map((part) => ({
      ...part,
      shape: reframeShape(part.shape, how),
    })),
    feather: round(area.feather * lengthScale(how, 'short')),
    ...(area.modify
      ? { modify: area.modify.map((change) => reframeChange(change, how)) }
      : {}),
  };
}

/** Where the corner an edge was first refined from lies then; nothing once it is the picture's own. */
function cornerIn(how: Reframe, now = { x: 0, y: 0 }) {
  const { x, y } = pixelBox(how, { ...now, width: 0, height: 0 });
  return x || y ? { corner: { x, y } } : {};
}

/** A change of a selection after the canvas changes size round it: its lengths, strokes and box as many pixels as they were. */
function reframeChange(change: AreaModify, how: Reframe): AreaModify {
  const scale = lengthScale(how, 'short');
  const length = (share: number) => round(share * scale);
  const within = change.within ? { within: pixelBox(how, change.within) } : {};
  switch (change.kind) {
    case 'expand':
    case 'contract':
    case 'border':
    case 'smooth':
      return { ...change, amount: length(change.amount), ...within };
    case 'refine':
      return { ...change, radius: length(change.radius), ...within };
    case 'hair':
      return {
        ...change,
        reach: length(change.reach),
        ...(change.strokes
          ? {
              strokes: reframeStrokes<EdgeStroke & { from?: undefined }>(
                change.strokes,
                how,
              ),
            }
          : {}),
        ...within,
      };
    case 'edge': {
      const { corner, ...edge } = change;
      return {
        ...edge,
        specks: length(edge.specks),
        even: length(edge.even),
        radius: length(edge.radius),
        move: length(edge.move),
        ...cornerIn(how, corner),
        ...(edge.strokes
          ? {
              strokes: reframeStrokes<EdgeStroke & { from?: undefined }>(
                edge.strokes,
                how,
              ),
            }
          : {}),
        ...within,
      };
    }
    default:
      return { ...change, ...within };
  }
}

/** Same size, top left kept: nothing moves. */
const unchanged = ({ from, to, at, turned }: Reframe) =>
  !turned &&
  from.width === to.width &&
  from.height === to.height &&
  at.x === 0 &&
  at.y === 0;

/** `how` moved by whole pixels so `box` (0–1 of the new picture) is on it, when it is no larger. */
function withinCanvas(how: Reframe, box: Rect): Reframe {
  const { to, at } = how;
  const by = (start: number, size: number, side: number) =>
    size > 1 + 1e-9
      ? 0
      : Math.round((Math.min(Math.max(start, 0), 1 - size) - start) * side) + 0;
  return {
    ...how,
    at: {
      x: at.x + by(box.x, box.width, to.width),
      y: at.y + by(box.y, box.height, to.height),
    },
  };
}

/**
 * How a smart object's own canvas (its `source`, and what is on it) moves
 * when the canvas changes size: by whole pixels into the new picture when
 * it would be left partly outside (a crop past the spot its label was laid
 * out in, which would leave it nothing to show), else not at all. Its box
 * stays: what it shows is the same. Null for a layer nothing transforms.
 */
function canvasMove(step: Step, how: Reframe): Reframe | null {
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const { placement, source } = valuesOf(tool, step);
  const area = source as Rect | undefined;
  if (!area || !placement || !movesPicture(placement as Placement, area)) {
    return null;
  }
  if (how.turned) {
    const bent = isDistorted(placement as Placement) && !isLevel(how);
    // What is bent by a mesh turns with its box: on it, nothing does.
    const on: Reframe = bent
      ? { ...how, turned: undefined, at: { x: 0, y: 0 } }
      : how;
    return withinCanvas(on, boundsOf(area, unitMap(on)));
  }
  const along = (
    start: number,
    size: number,
    from: number,
    to: number,
    at: number,
  ) => {
    const width = size * from;
    const was = start * from + at;
    if (width > to) return 0;
    return Math.round(Math.min(Math.max(was, 0), to - width) - was);
  };
  const x = along(area.x, area.width, how.from.width, how.to.width, how.at.x);
  const y = along(
    area.y,
    area.height,
    how.from.height,
    how.to.height,
    how.at.y,
  );
  return { ...how, at: { x: how.at.x + x, y: how.at.y + y } };
}

/**
 * The photo's steps after its canvas changes size around its layers: the
 * layers (`reframeStep`); canvas and export steps stay as they are. What
 * is on a smart object moves with its canvas (`canvasMove`).
 */
export function reframeSteps(photo: PhotoDocument, how: Reframe): Step[] {
  if (unchanged(how)) return photo.steps;
  const [start, end] = zoneSpans(photo).layer;
  const moves = new Map<string, Reframe>();
  for (const step of photo.steps.slice(start, end)) {
    if (step.toolId !== BOARD_TOOL || !step.groupId) continue;
    const move = canvasMove(step, how);
    if (move) moves.set(step.groupId, move);
  }
  return photo.steps.map((step, index) => {
    if (index < start || index >= end) return step;
    // The outermost smart object it is on, or is.
    const chain = groupChain(photo.groups, step.groupId);
    for (let i = chain.length - 1; i >= 0; i--) {
      const move = moves.get(chain[i]);
      if (!move) continue;
      // Laid on that one as it shows: at places of the photo.
      if (step.onShown && step.groupId === chain[i]) continue;
      const own = step.toolId === BOARD_TOOL && step.groupId === chain[i];
      return reframeStep(step, move, own ? how : move);
    }
    return reframeStep(step, how);
  });
}

/**
 * Where the picture the layers draw on is on the photo, in its pixels,
 * when crops alone change the canvas (`source` is the photo's size), or
 * crops and then sizes (`onlyScales`: what is on it keeps its share of
 * the crop's picture); null when another canvas step does (a turn, a
 * border, a crop after a size …).
 */
export function cropFrame(
  photo: PhotoDocument,
  source: Size,
): { x: number; y: number; width: number; height: number } | null {
  const tool = getTool(CROP_TOOL);
  if (!tool) return null;
  const [start, end] = zoneSpans(photo).canvas;
  let frame = { x: 0, y: 0, width: source.width, height: source.height };
  let sized = false;
  for (const step of photo.steps.slice(start, end)) {
    // Camera RAW and the photo's lens leave its size and its corners.
    if (!isStepOn(photo, step) || step.toolId === RAW_TOOL) continue;
    if (step.photoSide) continue;
    if (onlyScales(step)) {
      sized = true;
      continue;
    }
    if (sized || step.toolId !== CROP_TOOL) return null;
    const { area, aspect } = valuesOf(tool, step);
    const size = { width: frame.width, height: frame.height };
    const kept = pixelRect(
      fitAspect(area as Rect, parseAspect(aspect), size),
      size,
    );
    frame = {
      x: frame.x + kept.x,
      y: frame.y + kept.y,
      width: kept.width,
      height: kept.height,
    };
  }
  return frame;
}

/**
 * Whether a layer has a place on the picture (a box, a stroke, a mask), so
 * it would be somewhere else on it were the picture cut or padded under
 * it: one `reframeStep` would move.
 */
export const isPlaced = (step: Step): boolean =>
  stepZone(step) === 'layer' && reframeStep(step, SOME_REFRAME) !== step;

/** Whether a layer of the photo has a place on the picture (`isPlaced`). */
export const hasPlacedLayers = (photo: Pick<PhotoDocument, 'steps'>): boolean =>
  photo.steps.some(isPlaced);

/** The canvas a little smaller on each side, to see what would move. */
const SOME_REFRAME: Reframe = {
  from: { width: 1000, height: 1000 },
  to: { width: 800, height: 900 },
  at: { x: -70, y: -30 },
  anchored: 'follow',
};

/**
 * The layers of `after` kept on the photo's pixels when the picture under
 * them moved since `before` (`canvasChange`), as Photoshop's layers stay
 * put when the canvas is cropped: a crop, a turn or a mirror added,
 * changed, hidden or taken away does not move or squeeze what is on it.
 * Text in a fixed spot follows the frame. The steps as they are when
 * nothing moved, or it can't be told how.
 */
export function keepLayers(
  before: PhotoDocument,
  after: PhotoDocument,
  source: Size,
): Step[] {
  const how = canvasChange(before, after, source);
  return how && how !== 'lost' ? reframeSteps(after, how) : after.steps;
}

/**
 * The document an edit leaves (`settle`), its crop's frame (`keepFrame`),
 * its layers, its selections and what its layout places (guides, counts)
 * kept on the photo's pixels when the edit moves the picture under them
 * (`keepLayers`; `source` is the photo's size). A selection the edit
 * sets is where it says; an edit already `placed` stays as it is.
 */
export function settleOn(
  photo: PhotoDocument,
  edit: Edit<unknown>,
  source: Size,
): PhotoDocument {
  const left = settle(photo, edit);
  if (edit.placed) return left;
  const steps = keepFrame(photo, left, source);
  const settled = steps === left.steps ? left : { ...left, steps };
  const how = canvasChange(photo, settled, source);
  if (!how || how === 'lost') {
    if (!settled.drawn || edit.drawn) return settled;
    // Where things went can't be told: what was selected is found there again.
    const drawn = how ? [] : drawnOf(settled);
    if (drawn.length === settled.drawn.length) return settled;
    const { drawn: _, ...rest } = settled;
    return drawn.length ? { ...rest, drawn } : rest;
  }
  // A light the whole document has turns with the layers it shines on.
  return withGlobalLight(settled, {
    ...settled,
    steps: reframeSteps(settled, how),
    // Those an edit sets say where things are after it.
    ...(settled.comps && !edit.comps
      ? { comps: reframeComps(settled, (now) => reframeSteps(now, how)) }
      : {}),
    ...reframeSelections(settled, how, edit),
    ...(edit.layout
      ? {}
      : layoutMoved(settled.layout, pixelMap(how), how.from)),
  });
}

/**
 * What `before` had selected came to (`made`), as pictures of what `now`
 * has: the same once crops moved the photo under it, or nothing did. None
 * where it can't be told, or something else is selected.
 */
export function picturesNow(
  before: Pick<PhotoDocument, 'steps' | 'groups' | 'area' | 'channels'>,
  now: Pick<PhotoDocument, 'steps' | 'groups' | 'area' | 'channels'>,
  source: Size,
  made: readonly KeptPicture[],
): KeptPicture[] {
  const how = canvasChange(before, now, source);
  if (how === 'lost') return [];
  const was = { ...before, drawn: [...made] };
  if (!how) return drawnOf(now, was.drawn);
  // Changed since, by a hand quicker than this, it is of none of them.
  const kept = <T extends Area | undefined>(area: T, then: T): T =>
    area && then && isAlike(reframeArea(area, how), then) ? then : area;
  const is = {
    area: kept(before.area, now.area),
    channels: before.channels?.map((channel, i) => ({
      ...channel,
      area: kept(channel.area, now.channels?.[i]?.area ?? channel.area),
    })),
  };
  return drawnOf(
    now,
    picturesMoved(was, is, (shape) => reframeShape(shape, how)),
  );
}

/** Two areas that are one, to what the numbers of a few crops one after another may be apart. */
function isAlike(a: Area, b: Area): boolean {
  const told = (area: Area) =>
    JSON.stringify(area, (_, value) =>
      typeof value === 'number' ? Math.round(value * 1e6) / 1e6 + 0 : value,
    );
  return told(a) === told(b);
}

/** The selection and the saved ones on their pixels, but for those an edit set itself. */
export function reframeSelections(
  photo: Pick<PhotoDocument, 'area' | 'channels' | 'drawn'>,
  how: Reframe,
  set: Pick<Edit<unknown>, 'area' | 'channels'> = {},
): Pick<PhotoDocument, 'area' | 'channels' | 'drawn'> {
  const { area, channels } = photo;
  const moved = {
    ...(area && set.area === undefined ? { area: reframeArea(area, how) } : {}),
    ...(channels?.length && !set.channels
      ? {
          channels: channels.map((channel) => ({
            ...channel,
            area: reframeArea(channel.area, how),
          })),
        }
      : {}),
  };
  if (!photo.drawn) return moved;
  const drawn = picturesMoved(photo, { ...photo, ...moved }, (shape) =>
    reframeShape(shape, how),
  );
  return { ...moved, drawn: drawn.length ? drawn : undefined };
}
