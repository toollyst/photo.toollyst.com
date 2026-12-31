import { CALC_BLENDS, type CalcBlend } from '../../selection/calculations';
import {
  EDGE_BRUSHES,
  type EdgeBrush,
  type EdgeStroke,
} from '../../selection/edging/brushes';
import { hashString, stableStringify } from '../hash';
import { normalizeStroke, STROKE_SIZE } from '../path/stroke';
import { normalizePath, type PathData } from '../path/vector-path';
import { type Affine, invertAffine } from '../place/affine';
import { anywhereRect, clamp, clampRect } from '../place/geometry';
import type { Line, Rect, Stroke } from '../types';

/*
 * An area selection, as the marquee, lasso, Select Subject and the magic
 * wand make it in Photoshop: shapes added to, taken from or intersected
 * with each other in order, then softened and inverted. Positions are in
 * 0–1 units of the picture the layers draw on, so the same selection fits
 * a preview and the full size. It is a model, not pixels: the render worker
 * draws it when it is used (a mask, a fill, a cut, a copy), and when its
 * shapes are all outlines it can also be one vector path (`isVectorArea`).
 */

export const AREA_OPS = ['add', 'subtract', 'intersect'] as const;

/** Add: also this. Subtract: not this. Intersect: only where this is too. */
export type AreaOp = (typeof AREA_OPS)[number];

/** A thing found by its name; `off`: found, and left out of the selection. */
export type NamedBox = Rect & { off?: true };

/**
 * An outline's edge: smooth, or, with `antialias` false, each pixel all in
 * or all out (Photoshop's Anti-alias off). Said only by a shape without it.
 */
export type Edged = { antialias?: false };

export type AreaShape =
  /** A box, which may reach past the picture; so may an ellipse. */
  | { kind: 'rect'; rect: Rect }
  | ({ kind: 'ellipse'; rect: Rect } & Edged)
  /**
   * Lightroom's Linear Gradient: all in at the first point, fading to out
   * at the second, straight across the picture.
   */
  | { kind: 'linear'; line: Line }
  /**
   * Lightroom's Radial Gradient: the ellipse in `rect`, all in toward its
   * middle, fading out over its outer `feather` % (0–100) of the way.
   */
  | { kind: 'radial'; rect: Rect; feather: number }
  /** A freehand or polygon outline, closed, filled nonzero. */
  | ({ kind: 'lasso'; path: PathData } & Edged)
  /**
   * The main subject, as the cutout model finds it, in what it looks at
   * (`Sampled`).
   */
  | ({ kind: 'subject' } & Sampled)
  /**
   * Pixels like the one at x, y (0–1): each channel within `tolerance`
   * (0–255) of it. Contiguous: only those joined to it, as the magic wand.
   * In what it looks at (`Sampled`). `color` (#rrggbb, #rrggbbaa) is what
   * was picked: what it goes by once a crop leaves the point off the
   * picture, from the side it was cut off at.
   */
  | ({
      kind: 'color';
      x: number;
      y: number;
      tolerance: number;
      contiguous: boolean;
      color?: string;
    } & Sampled)
  /** Where a layer (a step, or a layer's group id) draws, as it is shown. */
  | { kind: 'layer'; id: string }
  /**
   * Color Range: softly, pixels near the sampled `colors` (by
   * `fuzziness`, 0–200), or a family of colors, a band of tones (`low`–
   * `high`, 0–100, for `luminance`) or skin. In what it looks at.
   */
  | ({
      kind: 'range';
      select: RangePreset;
      colors: string[];
      fuzziness: number;
      low: number;
      high: number;
    } & Sampled)
  /** Select Sky: the sky, as a model on the device finds it. In what it looks at. */
  | ({ kind: 'sky' } & Sampled)
  /**
   * Select People: the people a model on the device finds, all of them
   * (`person` null) or one (its index, 0 the leftmost), whole or in
   * `parts` (face skin, hair, lips …; none is the whole person). `box` is
   * round that one as they were picked: they are who is most in it, however
   * many are left to count. In what it looks at.
   */
  | ({
      kind: 'people';
      person: number | null;
      parts: PersonPart[];
      box?: Rect;
    } & Sampled)
  /**
   * Select Objects: the thing in `rect` (0–1), as a promptable model finds
   * it, brushed over with `strokes` too when given; kept inside the box.
   * Or the thing at one point, `at`: one of the model's three answers
   * (`take`; without it, the one it starts with), `rect` then the box it
   * was found in, which is what is asked once a crop leaves the point off
   * the picture. In what it looks at. `over`: brushed over with no box, the
   * thing under each stroke, one after another as `quick`'s; without it,
   * strokes are as they were asked before: all at once, in their box.
   */
  | ({
      kind: 'object';
      rect: Rect;
      strokes?: Stroke[];
      at?: { x: number; y: number };
      take?: ObjectTake;
      over?: true;
    } & Sampled)
  /**
   * Things found by their name: `words`, as a person said them, and the
   * box (0–1) of each, its edge found in it as an object's is. In what it
   * looks at.
   */
  | ({ kind: 'named'; words: string; boxes: NamedBox[] } & Sampled)
  /**
   * Depth Range: what lies between `near` and `far` (0 the nearest of the
   * picture, 100 the farthest, as a depth model finds them), fading out
   * over `feather` more on each side. In what it looks at.
   */
  | ({ kind: 'depth'; near: number; far: number; feather: number } & Sampled)
  /** Focus Area: what is sharp; `range` 0–100, more takes in softer detail. */
  | ({ kind: 'focus'; range: number } & Sampled)
  /**
   * Quick Selection: brushed over, it runs out to the edges of what was
   * brushed. `over`: each stroke in turn on what the parts before it make,
   * adding to that or, where it erases, taking from it
   * (`selection/spread`); how the part is combined says nothing then.
   * Without it, as it was found before: strokes that add, all at once
   * (`selection/quick.ts`).
   */
  | ({ kind: 'quick'; strokes: Stroke[]; over?: true } & Sampled)
  /**
   * Painted by hand (Quick Mask): strokes that add, or erase where they
   * erase what the strokes before them painted. `over`: painted, one after
   * another, on what the parts before it make, so an erasing stroke takes
   * from that too, and one that adds puts back what an earlier one took;
   * how the part is combined says nothing then.
   */
  | { kind: 'paint'; strokes: Stroke[]; over?: true }
  /**
   * Pixels kept as an asset (an alpha channel a Photoshop file brought):
   * its alpha stretched over the picture, opaque in, clear out. `bounds`
   * (0–1 of the picture it is of): the box round all that is in, told when
   * it was drawn; left out, it isn't known. `found`: what was looked for,
   * where these pixels are what was found of it (`isFindable`): not looked
   * for again as the picture changes, but to ask again, or on another photo.
   * `stays`: it is of the photo under a layer, not of what the layer draws,
   * so it stays where it is as the layer moves.
   */
  | {
      kind: 'pixels';
      asset: string;
      bounds?: Rect;
      found?: AreaShape;
      stays?: true;
    }
  /**
   * A color channel's light as the selection (Photoshop's ⌘-click on a
   * channel): bright pixels in, dark ones out, the rest partly. In what it
   * looks at.
   */
  | ({ kind: 'channel'; channel: AreaChannel } & Sampled)
  /**
   * An earlier selection, whole, with its own soft edge and inversion: what
   * a shape is added to once the selection was softened or inverted.
   * `drawn`: it as pixels, kept so an edge found in the picture isn't found
   * again at every change under it. `bare`: its soft edge and what was done
   * to it as a whole (an edge refined) are left off for now.
   */
  | { kind: 'area'; area: Area; drawn?: AreaDrawn; bare?: true }
  /**
   * A selection moved, scaled, turned or slanted as a whole (Select ›
   * Transform Selection), when it is not outlines to move point by point:
   * `matrix` maps 0–1 units of the picture (canvas order), made in its
   * pixels (`core/area/area-transform.ts`).
   */
  | {
      kind: 'moved';
      area: Area;
      matrix: Affine;
      /**
       * It stands for a layer's own mask (a rectangle, an ellipse, pixels)
       * that the picture under it moved: that mask again once it is back.
       */
      own?: true;
    }
  /**
   * Photoshop's Calculations: `source`'s mask blended onto `onto`'s by
   * `blend` at `opacity` (0–100), as two channels make a new one.
   */
  | {
      kind: 'calc';
      source: Area;
      onto: Area;
      blend: CalcBlend;
      opacity: number;
    };

/**
 * What Subject and Color look at: one layer drawn alone (`from`, a step or
 * layer id), or the picture as it showed up to step `upTo` (set when it is
 * selected, so layers added later, a fill of it, don't change it; `AS_OPENED`
 * when there was no layer on it), or, with neither, the picture as it shows.
 * `without`: steps put in under there since by what was done with the
 * selection (an erase, a correction of that part), which it doesn't see:
 * it stays what was selected.
 */
export type Sampled = { from?: string; upTo?: string; without?: string[] };

/** `upTo` of what was selected with no layer on the photo: the photo, through its crops and turns as they are now. */
export const AS_OPENED = 'photo';

/**
 * An area as pixels: what it was drawn as (`shape`: kept pixels, or those
 * moved since), and of what (`of`: `areaName`). Once the area is another,
 * these aren't its pixels any more: it is drawn from its values again.
 */
export type AreaDrawn = { of: string; shape: AreaShape };

export type AreaPart = {
  op: AreaOp;
  shape: AreaShape;
  /** Left out for now, as if it weren't there. */
  off?: true;
};

/** The channels a selection can be loaded from: one color, or the light of all. */
export const AREA_CHANNELS = ['red', 'green', 'blue', 'luminosity'] as const;

export type AreaChannel = (typeof AREA_CHANNELS)[number];

/** What of a thing a point takes, of the model's answers: the smallest (a shirt), the largest (who wears it), or between. */
export const OBJECT_TAKES = ['part', 'middle', 'whole'] as const;

export type ObjectTake = (typeof OBJECT_TAKES)[number];

/**
 * The parts of a person Select People takes: the whole person, or the skin
 * of the face or the body, hair, clothes, brows, the whites of the eyes,
 * irises and pupils, lips, teeth.
 */
export const PERSON_PARTS = [
  'person',
  'face-skin',
  'body-skin',
  'hair',
  'clothes',
  'eyebrows',
  'sclera',
  'iris',
  'lips',
  'teeth',
] as const;

export type PersonPart = (typeof PERSON_PARTS)[number];

/** Color Range's choices: the sampled colors, a family, tones, or skin. */
export const RANGE_PRESETS = [
  'sampled',
  'reds',
  'yellows',
  'greens',
  'cyans',
  'blues',
  'magentas',
  'highlights',
  'midtones',
  'shadows',
  'luminance',
  'skin',
] as const;

export type RangePreset = (typeof RANGE_PRESETS)[number];

/** Select › Modify's changes of the outline, by `amount` (% of the shorter side). */
export const AREA_RESHAPES = [
  'expand',
  'contract',
  'border',
  'smooth',
] as const;

/**
 * A change of the whole selection so far, in order, before its soft edge:
 * Select › Modify (expand, contract, border, smooth); Grow and Similar
 * (pixels joined to it, or anywhere, whose colors are like the selected
 * ones, within `tolerance` 0–255); the edge refined (`AreaEdge`); and
 * `refine`, an edge refined as it was before that (`selection/refine.ts`),
 * kept for the selections that have it. Grow, Similar, an edge found again
 * and Refine look at the picture (`Sampled`). Each may be made `within` one box (0–1 of the picture) only, fading in
 * at its edge: a roof's edge refined with a small radius, a tree line's
 * with a large one.
 */
export type AreaModify = (
  | { kind: (typeof AREA_RESHAPES)[number]; amount: number }
  | ({ kind: 'grow' | 'similar'; tolerance: number } & Sampled)
  | ({
      kind: 'refine';
      radius: number;
      smooth: number;
      contrast: number;
      shift: number;
    } & Sampled)
  | AreaHair
  | AreaEdge
) & { within?: Rect };

/**
 * The hair, fur or veil along the edge found by a model in the picture it
 * was selected in (`selection/hair`): `reach` out from the edge, in % of the
 * shorter side, and under strokes that look farther (`find`); where one puts
 * it back (`back`) the edge is as it was.
 */
export type AreaHair = {
  kind: 'hair';
  reach: number;
  strokes?: EdgeStroke[];
} & Sampled;

/**
 * An edge refined (Photoshop's Select and Mask; `selection/edging`), in this
 * order: pieces and holes smaller than a square `specks` wide go, it is
 * evened over `even`, found again from the picture `radius` each side, the
 * `strokes` painted on it in turn, made firmer by `contrast` (0–100) or
 * `whole`, and moved out (`move`, less than 0 in). Lengths are % of the
 * shorter side; 0 is nothing of it. What looks at the picture (a radius, a
 * stroke that finds) looks at the one it was first refined by.
 */
export type AreaEdge = {
  kind: 'edge';
  specks: number;
  even: number;
  radius: number;
  contrast: number;
  move: number;
  strokes?: EdgeStroke[];
  /**
   * Where the corner of the picture it was first refined on lies now, 0–1 of
   * it, once a crop moved it: what it was worked out by there stays.
   */
  corner?: { x: number; y: number };
  /**
   * The selection's soft edge is worked out as the rest of this is, though
   * there may be nothing else of it: one set from before this was is drawn
   * as it was then.
   */
  soft?: true;
  /**
   * Its pieces are in whole before it is moved (`inWhole`): what fills the
   * place of a thing would leave a ghost of it where it is only half
   * selected, and has nothing to do where it hardly is.
   */
  whole?: true;
} & Sampled;

/** The values of an edge that are numbers. */
export const EDGE_VALUES = [
  'specks',
  'even',
  'radius',
  'contrast',
  'move',
] as const;

export type EdgeValue = (typeof EDGE_VALUES)[number];

/** Whether a change looks at the picture; an edge only where it is found again. */
export const changeLooks = (change: AreaModify): boolean => {
  switch (change.kind) {
    case 'grow':
    case 'similar':
    case 'refine':
    case 'hair':
      return true;
    case 'edge':
      return (
        change.radius > 0 ||
        !!change.strokes?.some(({ brush }) => brush === 'find')
      );
    default:
      return false;
  }
};

export type Area = {
  /** In order: the first is usually added to nothing. */
  parts: AreaPart[];
  /** It starts as all of the picture, not as nothing: what its first part takes is taken from that. */
  shown?: true;
  /**
   * Soft edge, in % of the picture's shorter side, as masks have: 0–50 as
   * it is given, more once the picture is cropped round it.
   */
  feather: number;
  /** Everything but the shapes. */
  invert: boolean;
  /** Changes of the shapes together, in order, before the soft edge. */
  modify?: AreaModify[];
  /**
   * How much of what was behind it is taken from the colors along its soft
   * edge once it is a mask or a layer (0–100): the mask's own
   * `maskDecontaminate`. Nothing of the selection's shape.
   */
  decontaminate?: number;
};

/** Shapes that are outlines, which paper.js can combine into one path. */
export const VECTOR_AREA_KINDS: readonly AreaShape['kind'][] = [
  'rect',
  'ellipse',
  'lasso',
];

/**
 * Whether the area's shapes are all outlines (an earlier selection in it
 * without a soft edge too), so it moves point by point.
 */
export const isOutlineArea = (area: Area): boolean =>
  everyOutline(area, () => true);

/**
 * Whether it can be one vector path: all outlines, every one smooth (a
 * path's edge always is). Its own soft edge and inversion a vector mask
 * keeps as they are.
 */
export const isVectorArea = (area: Area): boolean =>
  everyOutline(area, (shape) => (shape as Edged).antialias !== false);

const everyOutline = (
  area: Area,
  take: (shape: AreaShape) => boolean,
): boolean =>
  !area.modify?.length &&
  !area.shown &&
  area.parts.every(({ shape }) =>
    shape.kind === 'area'
      ? shape.area.feather === 0 && everyOutline(shape.area, take)
      : VECTOR_AREA_KINDS.includes(shape.kind) && take(shape),
  );

/** Shapes that look at the picture (`Sampled`). */
const LOOKING: ReadonlySet<string> = new Set<AreaShape['kind']>([
  'subject',
  'sky',
  'people',
  'object',
  'depth',
  'color',
  'named',
  'range',
  'focus',
  'quick',
  'channel',
]);

/** Whether a shape looks at the picture. */
export const shapeLooks = ({ kind }: { kind: string }): boolean =>
  LOOKING.has(kind);

/**
 * Whether what a shape selects can be found, kept as pixels and asked for
 * again: one that looks at the picture, or all but one (the background).
 */
export const isFindable = (shape: AreaShape): boolean => {
  if (shape.kind !== 'area') return shapeLooks(shape);
  const { parts, feather, modify, invert } = shape.area;
  const [part, ...more] = parts;
  return (
    invert &&
    !feather &&
    !modify?.length &&
    !more.length &&
    part?.op === 'add' &&
    shapeLooks(part.shape)
  );
};

/** A shape a brush makes on what the parts before it do, stroke by stroke. */
export type Over<S extends { kind: string }> = Extract<
  S,
  { kind: 'paint' | 'quick' | 'object' }
> & { strokes: Stroke[]; over: true };

/** Whether a shape is laid over what the parts before it make, however it is combined. */
export const isOver = <S extends { kind: string }>(
  shape: S,
): shape is S & Over<S> => (shape as { over?: true }).over === true;

/** Shapes drawn from the picture's size alone, looking at nothing on it. */
const ALONE: ReadonlySet<string> = new Set<AreaShape['kind']>([
  'rect',
  'ellipse',
  'lasso',
  'linear',
  'radial',
]);

/** Those, and what is kept with it: strokes painted, pixels made before. */
const KEPT: ReadonlySet<string> = new Set<AreaShape['kind']>([
  ...(ALONE as ReadonlySet<AreaShape['kind']>),
  'paint',
  'pixels',
]);

const everyShape = (area: Area, kinds: ReadonlySet<string>): boolean =>
  !(area.modify ?? []).some(changeLooks) &&
  area.parts.every(({ shape }) => {
    switch (shape.kind) {
      case 'area':
      case 'moved':
        return everyShape(shape.area, kinds);
      case 'calc':
        return everyShape(shape.source, kinds) && everyShape(shape.onto, kinds);
      default:
        return kinds.has(shape.kind);
    }
  });

/** Whether the area is drawn from the picture's size alone, whatever is on it. */
export const isAreaAlone = (area: Area): boolean => everyShape(area, ALONE);

/** Whether the area is the same whatever is on the picture: nothing in it looks at that. */
export const isAreaKept = (area: Area): boolean => everyShape(area, KEPT);

/** Whether strokes painted in the area reach only colors like the one under them (`Stroke.autoMask`): kept, what they come to is what the picture has there. */
export const strokesLook = (area: Area): boolean =>
  area.parts.some(({ shape }) => {
    switch (shape.kind) {
      case 'paint':
        return shape.strokes.some(({ autoMask }) => autoMask !== undefined);
      case 'area':
      case 'moved':
        return strokesLook(shape.area);
      case 'calc':
        return strokesLook(shape.source) || strokesLook(shape.onto);
      default:
        return false;
    }
  });

/** Whether kept pixels are of the photo under the layer, wherever they went since. */
export function isOfPhoto(shape: AreaShape): boolean {
  if (shape.kind === 'pixels') return shape.stays === true;
  return (
    shape.kind === 'moved' &&
    shape.area.parts.some((part) => isOfPhoto(part.shape))
  );
}

/** Whether every shape of a layer's area is the layer's own, and goes with it; `all`: what is of the photo under it too. */
export const isOwnArea = (area: Area, all = false): boolean =>
  area.parts.every((part) =>
    part.shape.kind === 'area'
      ? isOwnArea(part.shape.area, all)
      : (all || !isOfPhoto(part.shape)) &&
        isAreaKept({ parts: [part], feather: 0, invert: false }),
  );

/** Whether a layer's mask (its props) is its own, and bends as what is on the layer does. One by what is in the photo, or by another layer, stays. */
export function isOwnMask(props: Readonly<Record<string, unknown>>): boolean {
  switch (props.mask) {
    case 'rect':
    case 'ellipse':
    case 'linear':
    case 'brush':
    case 'path':
    case 'pixels':
      return true;
    case 'area': {
      const area = props.maskSelection as Area | null | undefined;
      return !!area && isOwnArea(area);
    }
    default:
      return false;
  }
}

export const DEFAULT_TOLERANCE = 32;

/** The most a length of a selection's edge is given: % of the shorter side, or pixels where that is more. */
type Most = { percent: number; pixels: number };
const MOST_FEATHER: Most = { percent: 50, pixels: 1000 };
const MOST_RESHAPE: Most = { percent: 25, pixels: 500 };
const MOST_RADIUS: Most = { percent: 10, pixels: 250 };

/**
 * The most each length of a selection's edge is given on a picture `short`
 * pixels on its shorter side, in % of it: never less than Photoshop's
 * (1000 px of feather, 500 px moved or evened, a radius of 250). What a
 * selection already has may be more: a crop leaves it a larger share.
 */
export function edgeLimits(short: number) {
  const of = ({ percent, pixels }: Most) =>
    short > 0 ? Math.max(percent, (100 * pixels) / short) : percent;
  const reshape = of(MOST_RESHAPE);
  return {
    feather: of(MOST_FEATHER),
    radius: of(MOST_RADIUS),
    specks: reshape,
    even: reshape,
    move: reshape,
    reshape,
  };
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isRect = (value: unknown): value is Rect =>
  typeof value === 'object' &&
  value !== null &&
  ['x', 'y', 'width', 'height'].every((key) =>
    finite((value as Record<string, unknown>)[key]),
  );

const isPoint = (value: unknown): value is { x: number; y: number } =>
  typeof value === 'object' &&
  value !== null &&
  finite((value as { x?: unknown }).x) &&
  finite((value as { y?: unknown }).y);

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64;

/** What a stored shape or change says it looks at (`Sampled`). */
function sampledOf(raw: Record<string, unknown>): Sampled {
  const without = Array.isArray(raw.without) ? raw.without.filter(isId) : [];
  return {
    ...(isId(raw.from) ? { from: raw.from } : {}),
    ...(isId(raw.upTo) ? { upTo: raw.upTo } : {}),
    ...(without.length ? { without } : {}),
  };
}

/**
 * A stored or given shape, made valid; null when it can't be. Selections
 * kept inside it are kept at any depth (RT-139; was 8, past which the
 * oldest went without a word). Where it is and how large are never
 * changed: on a picture cropped small it is many times the picture past
 * it, and is whole again once the crop goes. What a new one may be is
 * `newAreaShape`'s.
 */
export function normalizeAreaShape(value: unknown): AreaShape | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const sampled = sampledOf(raw);
  const edged: Edged = raw.antialias === false ? { antialias: false } : {};
  switch (raw.kind) {
    case 'rect':
      return isRect(raw.rect)
        ? { kind: 'rect', rect: anywhereRect(raw.rect) }
        : null;
    case 'ellipse':
      return isRect(raw.rect)
        ? { kind: 'ellipse', rect: anywhereRect(raw.rect), ...edged }
        : null;
    case 'linear': {
      const line = raw.line as Record<string, unknown> | null;
      if (!line || !['x1', 'y1', 'x2', 'y2'].every((k) => finite(line[k]))) {
        return null;
      }
      const { x1, y1, x2, y2 } = line as Line;
      return x1 === x2 && y1 === y2
        ? null
        : { kind: 'linear', line: { x1, y1, x2, y2 } };
    }
    case 'radial':
      return isRect(raw.rect)
        ? {
            kind: 'radial',
            // It may reach past the picture's edges, as Lightroom's does.
            rect: anywhereRect(raw.rect),
            feather: clamp(finite(raw.feather) ? raw.feather : 50, 0, 100),
          }
        : null;
    case 'lasso': {
      const path = normalizePath(raw.path, 'anywhere');
      // A lasso always closes, and needs three points to hold any area, or a curve.
      const closed = (path ?? [])
        .filter(
          ({ points }) =>
            points.length >= 3 || points.some((point) => point.in || point.out),
        )
        .map((subpath) => ({ ...subpath, closed: true }));
      return closed.length ? { kind: 'lasso', path: closed, ...edged } : null;
    }
    case 'subject':
      return { kind: 'subject', ...sampled };
    case 'color':
      if (!finite(raw.x) || !finite(raw.y)) return null;
      return {
        kind: 'color',
        x: raw.x,
        y: raw.y,
        tolerance: Math.round(
          clamp(
            finite(raw.tolerance) ? raw.tolerance : DEFAULT_TOLERANCE,
            0,
            255,
          ),
        ),
        contiguous: raw.contiguous !== false,
        ...(typeof raw.color === 'string' && PICKED.test(raw.color)
          ? { color: raw.color.toLowerCase() }
          : {}),
        ...sampled,
      };
    case 'layer':
      return isId(raw.id) ? { kind: 'layer', id: raw.id } : null;
    case 'pixels': {
      if (!isId(raw.asset)) return null;
      const found = normalizeAreaShape(raw.found);
      return {
        kind: 'pixels',
        asset: raw.asset,
        ...(isRect(raw.bounds) ? { bounds: anywhereRect(raw.bounds) } : {}),
        ...(found && isFindable(found) ? { found } : {}),
        ...(raw.stays === true ? { stays: true as const } : {}),
      };
    }
    case 'range': {
      const select = RANGE_PRESETS.includes(raw.select as RangePreset)
        ? (raw.select as RangePreset)
        : 'sampled';
      const colors = Array.isArray(raw.colors)
        ? raw.colors.filter(
            (c): c is string => typeof c === 'string' && HEX.test(c),
          )
        : [];
      if (select === 'sampled' && !colors.length) return null;
      return {
        kind: 'range',
        select,
        colors,
        fuzziness: clamp(finite(raw.fuzziness) ? raw.fuzziness : 40, 0, 200),
        low: clamp(finite(raw.low) ? raw.low : 0, 0, 100),
        high: clamp(finite(raw.high) ? raw.high : 100, 0, 100),
        ...sampled,
      };
    }
    case 'sky':
      return { kind: 'sky', ...sampled };
    case 'people': {
      const parts = Array.isArray(raw.parts)
        ? PERSON_PARTS.filter((part) => (raw.parts as unknown[]).includes(part))
        : [];
      const person = finite(raw.person)
        ? Math.round(Math.max(0, raw.person))
        : null;
      return {
        kind: 'people',
        person,
        parts: parts.length ? parts : ['person'],
        ...(person !== null && isRect(raw.box)
          ? { box: anywhereRect(raw.box) }
          : {}),
        ...sampled,
      };
    }
    case 'object': {
      if (raw.at !== undefined) {
        if (!isPoint(raw.at)) return null;
        const { x, y } = raw.at;
        return {
          kind: 'object',
          at: { x, y },
          ...(OBJECT_TAKES.includes(raw.take as ObjectTake)
            ? { take: raw.take as ObjectTake }
            : {}),
          // Not looked for yet, its box is where it is asked for.
          rect: anywhereRect(
            isRect(raw.rect) ? raw.rect : { x, y, width: 0, height: 0 },
          ),
          ...sampled,
        };
      }
      const all = strokesOf(raw.strokes);
      const over = raw.over === true && all.length > 0;
      const strokes = over ? all : all.filter((stroke) => !stroke.erase);
      const rect = isRect(raw.rect)
        ? anywhereRect(raw.rect)
        : strokes.length
          ? strokesBox(strokes)
          : null;
      if (!rect) return null;
      return {
        kind: 'object',
        rect,
        ...(strokes.length ? { strokes } : {}),
        ...(over ? { over } : {}),
        ...sampled,
      };
    }
    case 'named': {
      const words = typeof raw.words === 'string' ? raw.words.trim() : '';
      if (!words) return null;
      return {
        kind: 'named',
        words: words.slice(0, WORDS_MOST),
        // Not looked for yet, it has none.
        boxes: (Array.isArray(raw.boxes) ? raw.boxes : [])
          .filter(isRect)
          .slice(0, NAMED_MOST)
          .map((box: NamedBox) => ({
            ...anywhereRect(box),
            ...(box.off === true ? { off: true as const } : {}),
          })),
        ...sampled,
      };
    }
    case 'depth': {
      const near = clamp(finite(raw.near) ? raw.near : 0, 0, 100);
      const far = clamp(finite(raw.far) ? raw.far : 100, 0, 100);
      return {
        kind: 'depth',
        near: Math.min(near, far),
        far: Math.max(near, far),
        feather: clamp(finite(raw.feather) ? raw.feather : 10, 0, 100),
        ...sampled,
      };
    }
    case 'channel':
      return AREA_CHANNELS.includes(raw.channel as AreaChannel)
        ? { kind: 'channel', channel: raw.channel as AreaChannel, ...sampled }
        : null;
    case 'focus':
      return {
        kind: 'focus',
        range: clamp(finite(raw.range) ? raw.range : 50, 0, 100),
        ...sampled,
      };
    case 'quick':
    case 'paint': {
      const strokes = strokesOf(raw.strokes);
      if (!strokes.length) return null;
      const over = raw.over === true ? { over: true as const } : {};
      return raw.kind === 'quick'
        ? { kind: 'quick', strokes, ...over, ...sampled }
        : { kind: 'paint', strokes, ...over };
    }
    case 'area': {
      const area = normalizeArea(raw.area);
      const drawn = drawnOf(raw.drawn);
      return area
        ? {
            kind: 'area',
            area,
            ...(drawn ? { drawn } : {}),
            ...(raw.bare === true ? { bare: true as const } : {}),
          }
        : null;
    }
    case 'moved': {
      const area = normalizeArea(raw.area);
      const matrix = raw.matrix;
      if (
        !area ||
        !Array.isArray(matrix) ||
        matrix.length !== 6 ||
        !matrix.every(finite)
      ) {
        return null;
      }
      // Kept as it is (a slant near 90° on a 10× scale reaches past 10^4;
      // RT-139): any map that can be undone.
      const kept = matrix as Affine;
      return invertAffine(kept)
        ? {
            kind: 'moved',
            area,
            matrix: kept,
            ...(raw.own === true ? { own: true } : {}),
          }
        : null;
    }
    case 'calc': {
      const source = normalizeArea(raw.source);
      const onto = normalizeArea(raw.onto);
      if (!source || !onto) return null;
      const opacity = Number(raw.opacity);
      return {
        kind: 'calc',
        source,
        onto,
        blend: CALC_BLENDS.includes(raw.blend as CalcBlend)
          ? (raw.blend as CalcBlend)
          : 'multiply',
        opacity: Number.isFinite(opacity)
          ? Math.min(100, Math.max(0, opacity))
          : 100,
      };
    }
    default:
      return null;
  }
}

/** The pixels an area is kept as, made valid: kept ones, or those moved since. */
function drawnOf(value: unknown): AreaDrawn | null {
  const { of, shape } = (value ?? {}) as Record<string, unknown>;
  const kept = normalizeAreaShape(shape);
  if (!isId(of) || !kept) return null;
  return isAreaKept({
    parts: [{ op: 'add', shape: kept }],
    feather: 0,
    invert: false,
  })
    ? { of, shape: kept }
    : null;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** A color picked: with its alpha where it isn't solid. */
const PICKED = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

const strokesOf = (value: unknown): Stroke[] =>
  Array.isArray(value)
    ? value
        .map((stroke) => normalizeStroke(stroke, 'anywhere'))
        .filter((stroke): stroke is Stroke => stroke !== null)
    : [];

/**
 * The box round brush strokes (0–1), their brush's reach in: what an
 * object brushed over, without a box, is looked for in.
 */
function strokesBox(strokes: Stroke[]): Rect | null {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const { points, size } of strokes) {
    // Sizes are % of the shorter side; as a share of either side, about.
    const reach = size / 200;
    for (let i = 0; i + 1 < points.length; i += 2) {
      left = Math.min(left, points[i] - reach);
      right = Math.max(right, points[i] + reach);
      top = Math.min(top, points[i + 1] - reach);
      bottom = Math.max(bottom, points[i + 1] + reach);
    }
  }
  if (!Number.isFinite(left)) return null;
  return clampRect({
    x: Math.max(0, left),
    y: Math.max(0, top),
    width: Math.min(1, right) - Math.max(0, left),
    height: Math.min(1, bottom) - Math.max(0, top),
  });
}

/**
 * A shape given to select, made valid as a stored one is, and looking on
 * the picture: an object's box, and the point a color is taken at.
 */
export function newAreaShape(value: unknown): AreaShape | null {
  const shape = normalizeAreaShape(value);
  switch (shape?.kind) {
    case 'object':
      return shape.at
        ? {
            ...shape,
            at: { x: clamp(shape.at.x, 0, 1), y: clamp(shape.at.y, 0, 1) },
          }
        : { ...shape, rect: clampRect(shape.rect) };
    case 'color':
      return { ...shape, x: clamp(shape.x, 0, 1), y: clamp(shape.y, 0, 1) };
    default:
      return shape;
  }
}

/**
 * A stored or given change of a selection, made valid; null when it can't
 * be. The box it is made within stays where it is, as a shape does: over
 * all of a cropped picture, it is a part of the photo still.
 */
export function normalizeAreaModify(value: unknown): AreaModify | null {
  if (typeof value !== 'object' || value === null) return null;
  const change = modifyOf(value as Record<string, unknown>);
  const { within } = value as { within?: unknown };
  return change && isRect(within)
    ? { ...change, within: anywhereRect(within) }
    : change;
}

/**
 * A change given to make on a picture `short` pixels on its shorter side:
 * its lengths no more than one is given there (`edgeLimits`), its box kept
 * on the picture; one over all of it is none.
 */
export function newAreaModify(value: unknown, short = 0): AreaModify | null {
  const change = limited(normalizeAreaModify(value), edgeLimits(short));
  if (!change?.within) return change;
  const { within, ...all } = change;
  const box = clampRect(within);
  const whole = box.width >= 1 && box.height >= 1;
  return whole ? all : { ...all, within: box };
}

function limited(
  change: AreaModify | null,
  most: ReturnType<typeof edgeLimits>,
): AreaModify | null {
  switch (change?.kind) {
    case 'expand':
    case 'contract':
    case 'border':
    case 'smooth':
      return { ...change, amount: Math.min(change.amount, most.reshape) };
    case 'refine':
      return { ...change, radius: clamp(change.radius, 0.05, most.radius) };
    case 'hair':
      return { ...change, reach: Math.min(change.reach, most.radius) };
    case 'edge':
      return {
        ...change,
        specks: Math.min(change.specks, most.specks),
        even: Math.min(change.even, most.even),
        radius: Math.min(change.radius, most.radius),
        move: clamp(change.move, -most.move, most.move),
      };
    default:
      return change;
  }
}

/** Strokes painted on an edge, made valid: each where a crop leaves it. */
function edgeStrokesOf(value: unknown): EdgeStroke[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((each) => {
    const { brush, size, points } = (each ?? {}) as Record<string, unknown>;
    if (!EDGE_BRUSHES.includes(brush as EdgeBrush)) return [];
    if (!finite(size) || size <= 0 || !Array.isArray(points)) return [];
    const xy = points.filter(finite).map((n) => Math.round(n * 1e6) / 1e6);
    if (xy.length < 2) return [];
    return {
      brush: brush as EdgeBrush,
      size: clamp(size, STROKE_SIZE.min, STROKE_SIZE.max),
      points: xy.length % 2 ? xy.slice(0, -1) : xy,
    };
  });
}

function modifyOf(raw: Record<string, unknown>): AreaModify | null {
  const number = (key: string, fallback: number, min: number, max: number) =>
    clamp(finite(raw[key]) ? (raw[key] as number) : fallback, min, max);
  const sampled = sampledOf(raw);
  switch (raw.kind) {
    case 'expand':
    case 'contract':
    case 'border':
    case 'smooth':
      return finite(raw.amount) && raw.amount > 0
        ? { kind: raw.kind, amount: raw.amount }
        : null;
    case 'grow':
    case 'similar':
      return {
        kind: raw.kind,
        tolerance: Math.round(number('tolerance', DEFAULT_TOLERANCE, 0, 255)),
        ...sampled,
      };
    case 'refine':
      return {
        kind: 'refine',
        radius: finite(raw.radius) && raw.radius > 0 ? raw.radius : 1,
        smooth: number('smooth', 0, 0, 100),
        contrast: number('contrast', 0, 0, 100),
        shift: number('shift', 0, -100, 100),
        ...sampled,
      };
    case 'hair': {
      const strokes = edgeStrokesOf(raw.strokes).filter(
        ({ brush }) => brush === 'find' || brush === 'back',
      );
      return finite(raw.reach) && raw.reach > 0
        ? {
            kind: 'hair',
            reach: raw.reach,
            ...(strokes.length ? { strokes } : {}),
            ...sampled,
          }
        : null;
    }
    case 'edge': {
      const length = (key: EdgeValue) =>
        finite(raw[key]) ? Math.max(0, raw[key] as number) : 0;
      const strokes = edgeStrokesOf(raw.strokes);
      const { x, y } = (raw.corner ?? {}) as Record<string, unknown>;
      const edge: AreaEdge = {
        kind: 'edge',
        specks: length('specks'),
        even: length('even'),
        radius: length('radius'),
        contrast: number('contrast', 0, 0, 100),
        move: finite(raw.move) ? raw.move : 0,
        ...(strokes.length ? { strokes } : {}),
        ...(finite(x) && finite(y) && (x || y) ? { corner: { x, y } } : {}),
        ...(raw.soft === true ? { soft: true as const } : {}),
        ...(raw.whole === true ? { whole: true as const } : {}),
        ...sampled,
      };
      // Nothing of it left: no change.
      return edge.soft ||
        edge.whole ||
        strokes.length ||
        EDGE_VALUES.some((key) => edge[key])
        ? edge
        : null;
    }
    default:
      return null;
  }
}

/**
 * The layers an area draws (a layer's shape) or looks at (where a shape or
 * change was sampled, `from`), earlier selections and calculations in it
 * too: what a live mask of it reads (`layerReads`).
 */
export function areaLayerIds(area: Area | null | undefined): string[] {
  if (!area) return [];
  const from = (value: object) => {
    const id = (value as Sampled).from;
    return id ? [id] : [];
  };
  const ids = [
    ...area.parts.flatMap(({ shape }) => {
      switch (shape.kind) {
        case 'layer':
          return [shape.id];
        case 'area':
        case 'moved':
          return areaLayerIds(shape.area);
        case 'calc':
          return [...areaLayerIds(shape.source), ...areaLayerIds(shape.onto)];
        default:
          return from(shape);
      }
    }),
    ...(area.modify ?? []).flatMap(from),
  ];
  return [...new Set(ids)];
}

const partsOf = ({ shape }: AreaDrawn): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** The assets an area draws, earlier selections and calculations in it too. */
export function areaAssets(area: Area | null | undefined): string[] {
  if (!area) return [];
  return area.parts.flatMap(({ shape }) => {
    switch (shape.kind) {
      case 'pixels':
        return [shape.asset];
      case 'area':
        return shape.drawn
          ? [...areaAssets(shape.area), ...areaAssets(partsOf(shape.drawn))]
          : areaAssets(shape.area);
      case 'moved':
        return areaAssets(shape.area);
      case 'calc':
        return [...areaAssets(shape.source), ...areaAssets(shape.onto)];
      default:
        return [];
    }
  });
}

/** The most letters a thing is asked for in, and the most of it at once. */
const WORDS_MOST = 200;
export const NAMED_MOST = 100;

/** The items of the models each shape is found by (`models/catalog.ts`). */
const AREA_MODELS: Partial<Record<AreaShape['kind'], readonly string[]>> = {
  subject: ['cutout'],
  sky: ['sky'],
  // The faces tell people who touch apart.
  people: ['people', 'faces'],
  object: ['objects'],
  named: ['names', 'objects'],
  depth: ['depth'],
};

/** Shapes a model on the device finds. */
export const MODEL_AREA_KINDS = Object.keys(
  AREA_MODELS,
) as readonly AreaShape['kind'][];

/** The items of the models drawing an area runs, anywhere in it, each once. */
export function areaModelItems(area: Area | null | undefined): string[] {
  if (!area) return [];
  const items = area.parts.flatMap(({ shape }) => {
    switch (shape.kind) {
      case 'area':
      case 'moved':
        return areaModelItems(shape.area);
      case 'calc':
        return [...areaModelItems(shape.source), ...areaModelItems(shape.onto)];
      default:
        return AREA_MODELS[shape.kind] ?? [];
    }
  });
  if (area.modify?.some(({ kind }) => kind === 'hair')) items.push('hair');
  return [...new Set(items)];
}

/**
 * Whether drawing an area runs a model (the subject, the sky, people, an
 * object, depth or hair anywhere in it).
 */
export const areaUsesModel = (area: Area | null | undefined): boolean =>
  areaModelItems(area).length > 0;

/** What each stored area was read as: a value is never changed, only another put in its place. */
const areasRead = new WeakMap<object, Area | null>();

/**
 * A stored or given area, made valid: null when nothing in it is. Read as
 * often as you like: where a crop moved it to is never changed
 * (`normalizeAreaShape`), and the same one is read once, so a mask of
 * hundreds of strokes costs a move of another value nothing.
 */
export function normalizeArea(value: unknown): Area | null {
  if (typeof value !== 'object' || value === null) return null;
  let read = areasRead.get(value);
  if (read === undefined) {
    read = readArea(value);
    areasRead.set(value, read);
  }
  return read;
}

function readArea(value: object): Area | null {
  const { parts, shown, feather, invert, modify, decontaminate } =
    value as Record<string, unknown>;
  if (!Array.isArray(parts)) return null;
  const kept: AreaPart[] = [];
  for (const part of parts) {
    if (typeof part !== 'object' || part === null) continue;
    const { op, shape, off } = part as Record<string, unknown>;
    const normal = normalizeAreaShape(shape);
    if (!normal) continue;
    kept.push({
      op: AREA_OPS.includes(op as AreaOp) ? (op as AreaOp) : 'add',
      shape: normal,
      ...(off === true ? { off: true as const } : {}),
    });
  }
  // All of the picture is one without a part too.
  if (!kept.length && shown !== true) return null;
  const changes = Array.isArray(modify)
    ? modify
        .map(normalizeAreaModify)
        .filter((change): change is AreaModify => change !== null)
    : [];
  return {
    parts: kept,
    ...(shown === true ? { shown: true as const } : {}),
    feather: finite(feather) ? Math.max(0, feather) : 0,
    invert: invert === true,
    ...(changes.length ? { modify: changes } : {}),
    ...(finite(decontaminate) && decontaminate > 0
      ? { decontaminate: Math.min(100, Math.round(decontaminate)) }
      : {}),
  };
}

/** An area as it is written, by a short name: another, and what was drawn of it (`AreaDrawn`) is of it no more. */
export function areaName(area: Area): string {
  const said = stableStringify(area);
  return hashString(said) + hashString(`area ${said}`);
}
