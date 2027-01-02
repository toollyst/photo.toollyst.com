import {
  type Area,
  type AreaOp,
  type AreaPart,
  type AreaShape,
  areaName,
  normalizeArea,
  normalizeAreaShape,
  type PathData,
  type Rect,
  type Stroke,
  stableStringify,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { maskOf } from '../photo/own-steps';
import { isStepLocked } from '../read';
import { stepLayers } from '../step-layers';
import { maskStepOf } from './clip';
import { maskPixels, WHOLE } from './mask-pixels';

/*
 * A layer's mask as a list of parts, whatever kind it is: what a hand's
 * list shows, and what every change of one goes through. Reading it changes
 * nothing; a change writes it down as an area that draws the same but for
 * that. A photo's cutout keeps what it keeps the same way (`keep`), so it is
 * read and written here too, in place of a mask on it.
 *
 * What a list says is what shows: a part is added to, taken from or
 * intersected with all that is over it in the list, from nothing, or from
 * all of the layer where the first takes something away. An inverted mask is
 * kept as it is and drawn the other way round, so its parts are kept turned:
 * what adds to what shows is taken from what is kept (De Morgan). No part
 * is put a level down for it.
 */

/** Where a step keeps it: its layer's mask, or what a cutout keeps of the photo. */
export type MaskPlace = 'mask' | 'keep';

/** Parts in order, and whether they start from all of the picture. */
type Level = Pick<Area, 'parts' | 'shown'>;

export type MaskNow = Level & {
  stepId: string;
  place: MaskPlace;
  /** Soft edge of all of it, % of the shorter side. */
  feather: number;
  invert: boolean;
  /** How much of what it hides it does hide, %; all of it when left out. */
  density?: number;
  /** Switched off as a whole. */
  off: boolean;
  /** `none`: it has no mask, all of the layer shows. `model`: a cutout that keeps what a model finds. */
  is: 'parts' | 'none' | 'model';
};

export type MaskRow = {
  /** Where it is: its place among the parts, from the outermost. */
  path: readonly number[];
  /**
   * `part`: one that adds, takes away or intersects. `brush`: strokes over
   * all before it. `edge`: what is over it in the list, its edge refined.
   */
  role: 'part' | 'brush' | 'edge';
  /** How it is combined, as it shows. */
  op: AreaOp;
  /** What it is, without its own soft edge; of an edge, the shape it refines. */
  shape: AreaShape;
  /** All but the shape. */
  outside: boolean;
  off: boolean;
  /** Its own soft edge, % of the shorter side. */
  soft: number;
};

type Whole = Extract<AreaShape, { kind: 'area' }>;

const areaOf = (level: Level, more: Partial<Area> = {}): Area => ({
  parts: level.parts,
  ...(level.shown ? { shown: true as const } : {}),
  feather: 0,
  invert: false,
  ...more,
});

const levelOf = ({ parts, shown }: Level): Level => ({
  parts,
  ...(shown ? { shown } : {}),
});

/** A shape with a soft edge of its own. */
export const softened = (shape: AreaShape, soft: number): AreaShape =>
  soft > 0
    ? {
        kind: 'area',
        area: areaOf({ parts: [{ op: 'add', shape }] }, { feather: soft }),
      }
    : shape;

/** All but a shape; twice, it is that shape. */
function outsideOf(shape: AreaShape): AreaShape {
  const inner = insideOf(shape);
  return inner.outside
    ? inner.shape
    : {
        kind: 'area',
        area: areaOf({ parts: [{ op: 'add', shape }] }, { invert: true }),
      };
}

/** The one shape a part keeps whole inside it: null for more, or for one changed as a whole. */
function onlyIn(area: Area): AreaShape | null {
  const [part, ...more] = area.parts;
  return !more.length &&
    part?.op === 'add' &&
    !part.off &&
    !area.shown &&
    !area.modify?.length
    ? part.shape
    : null;
}

/** A shape that is all but another, as that one. */
function insideOf(shape: AreaShape): { shape: AreaShape; outside: boolean } {
  if (shape.kind === 'area' && shape.area.invert && !shape.area.feather) {
    const only = onlyIn(shape.area);
    if (only) return { shape: only, outside: true };
  }
  return { shape, outside: false };
}

/** A shape's own soft edge, and it without. */
function softOf(shape: AreaShape): { shape: AreaShape; soft: number } {
  if (shape.kind === 'area' && shape.area.feather > 0 && !shape.area.invert) {
    const only = !shape.drawn && !shape.bare && onlyIn(shape.area);
    if (only) return { shape: only, soft: shape.area.feather };
  }
  return { shape, soft: 0 };
}

/** The first part, when it is others kept whole with their edge refined, or softened together. */
function groupOf({ parts: [first] }: Level): Whole | null {
  if (first?.op !== 'add' || first.off || first.shape.kind !== 'area') {
    return null;
  }
  const { shape } = first;
  if (shape.area.invert) return null;
  return shape.area.modify?.length ||
    (shape.area.feather > 0 && !onlyIn(shape.area))
    ? shape
    : null;
}

/** An area kept whole, with the pixels it comes to when they are given. */
export function withDrawn(area: Area, drawn?: AreaShape | null): Whole {
  const kept = drawn && normalizeArea(area);
  return kept
    ? { kind: 'area', area, drawn: { of: areaName(kept), shape: drawn } }
    : { kind: 'area', area };
}

/** Parts without a level that says nothing: the first, when it is others just put together. */
function flat(level: Level): Level {
  const [first, ...rest] = level.parts;
  if (first?.op !== 'add' || first.off || first.shape.kind !== 'area') {
    return level;
  }
  const { area } = first.shape;
  if (level.shown || area.invert || area.feather || area.modify?.length) {
    return level;
  }
  const inner = flat(levelOf(area));
  return levelOf({ ...inner, parts: [...inner.parts, ...rest] });
}

/**
 * An area's parts, what was done to them as a whole but its inversion kept
 * in one; `drawn`: those pixels of that one.
 */
export function contentOf(
  area: Area,
  drawn?: AreaShape | null,
): { level: Level; invert: boolean } {
  const { invert, feather, modify } = area;
  const own = levelOf(area);
  return {
    invert,
    level:
      feather || modify?.length
        ? {
            parts: [
              {
                op: 'add',
                shape: withDrawn(
                  areaOf(own, { feather, ...(modify ? { modify } : {}) }),
                  drawn,
                ),
              },
            ],
          }
        : flat(own),
  };
}

const nothing = () => ({ parts: [], feather: 0, invert: false, off: false });

/** The mask of a layer of another kind than an area, as its one shape; null for none. */
function shapeOfMask(
  props: Readonly<Record<string, unknown>>,
): AreaShape | null {
  switch (props.mask) {
    case 'rect':
    case 'ellipse':
      return { kind: props.mask, rect: props.maskArea as Rect };
    case 'linear':
      return { kind: 'linear', line: props.maskLine } as AreaShape;
    case 'path':
      return { kind: 'lasso', path: props.maskPath as PathData };
    case 'brush':
      return { kind: 'paint', strokes: props.maskStrokes as Stroke[] };
    case 'pixels':
      return maskPixels(props);
    case 'subject':
      return { kind: 'subject' };
    case 'background':
      return outsideOf({ kind: 'subject' });
    case 'layer':
      return { kind: 'layer', id: props.maskLayer as string };
    default:
      return null;
  }
}

/** The mask a layer's props say (its layer's `mask*`); null for one a brightness makes, which is no area. */
export function maskIn(
  props: Readonly<Record<string, unknown>>,
): Omit<MaskNow, 'stepId' | 'place'> | null {
  const feather = Number(props.maskFeather) || 0;
  const invert = props.maskInvert === true;
  const off = props.maskOff === true;
  const density = Number(props.maskDensity ?? 100);
  const thin = density < 100 ? { density } : {};
  if (props.mask === 'layer' && props.maskLuminance) return null;
  if (props.mask === 'area') {
    const area = normalizeArea(props.maskSelection);
    if (!area) return { ...nothing(), is: 'none' };
    // Softened after it was turned round, it is that: kept in one part.
    const kept =
      area.invert && feather
        ? areaOf({ parts: [{ op: 'add', shape: { kind: 'area', area } }] })
        : area;
    const content = contentOf(kept);
    return {
      ...content.level,
      feather,
      invert: invert !== content.invert,
      ...thin,
      off,
      is: 'parts',
    };
  }
  const shape = shapeOfMask(props);
  if (!shape) return { ...nothing(), is: 'none' };
  // A gradient is soft already: it takes no edge of its own.
  const soft = props.mask === 'linear' ? 0 : feather;
  return {
    parts: [{ op: 'add', shape: softened(shape, soft) }],
    feather: 0,
    invert,
    ...thin,
    off,
    is: 'parts',
  };
}

export const CUTOUT_TOOL = 'layer:cutout';

/** Whether a step keeps its mask as what it keeps of the photo: a cutout without a mask of its own. */
export const keepsMask = (step: Pick<Step, 'toolId' | 'values'>): boolean =>
  step.toolId === CUTOUT_TOOL && !maskOf(step);

/** What a cutout keeps, as a mask. */
function keptIn(step: Step): Omit<MaskNow, 'stepId' | 'place'> {
  const area = normalizeArea(step.values.keep);
  if (!area) return { ...nothing(), is: 'model' };
  const { feather, ...rest } = area;
  // Its own soft edge is all of it's: only what was refined is of the parts.
  const { level } = contentOf({ ...rest, feather: 0 });
  return { ...level, feather, invert: area.invert, off: false, is: 'parts' };
}

/** The mask of the layer `id` (a step, or a layer by its group id) as its parts; null when it can hold none, `brightness` for one another layer's light makes. */
export function maskNow(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): MaskNow | 'brightness' | null {
  const step = maskStepOf(photo, id);
  if (!step) return null;
  if (keepsMask(step)) {
    return { ...keptIn(step), stepId: step.id, place: 'keep' };
  }
  const mask = maskIn(stepLayers(step)?.[0]?.props ?? {});
  return mask ? { ...mask, stepId: step.id, place: 'mask' } : 'brightness';
}

/* ---------- the list ---------- */

const TURNED: Record<'add' | 'subtract', AreaOp> = {
  add: 'subtract',
  subtract: 'add',
};

/** How a part shows in a mask drawn the other way round (`turned`), of how it is kept. */
function readPart(
  { op, shape: kept, off }: AreaPart,
  turned: boolean,
): Omit<MaskRow, 'path' | 'role'> {
  // All but something soft, or softened once it was turned round.
  const out = insideOf(kept);
  const { shape: hard, soft } = softOf(out.shape);
  const { shape, outside: also } = insideOf(hard);
  const outside = out.outside !== also;
  const said = { shape, outside, soft, off: off === true };
  if (!turned) return { ...said, op };
  if (op === 'intersect') return { ...said, op: 'add', outside: !outside };
  return op === 'add' && outside
    ? { ...said, op: 'intersect', outside: false }
    : { ...said, op: TURNED[op] };
}

/** The part that shows so, as it is kept. */
function writePart(
  op: AreaOp,
  shape: AreaShape,
  turned: boolean,
  off = false,
): AreaPart {
  const kept: AreaPart = !turned
    ? { op, shape }
    : op === 'intersect'
      ? { op: 'add', shape: outsideOf(shape) }
      : { op: TURNED[op], shape };
  return off ? { ...kept, off: true } : kept;
}

const isBrush = (shape: AreaShape) => shape.kind === 'paint' && !!shape.over;

function rowsOf(
  level: Level,
  turned: boolean,
  at: readonly number[],
): MaskRow[] {
  const group = groupOf(level);
  return level.parts.flatMap((part, index): MaskRow[] => {
    const path = [...at, index];
    if (group && index === 0) {
      return [
        ...rowsOf(levelOf(group.area), turned, path),
        {
          path,
          role: 'edge',
          op: 'add',
          shape: group,
          outside: false,
          off: group.bare === true,
          soft: group.area.feather,
        },
      ];
    }
    return [
      {
        ...readPart(part, turned),
        path,
        role: isBrush(part.shape) ? 'brush' : 'part',
      },
    ];
  });
}

/** The mask's parts as a list, the first drawn first. */
export const maskRows = (mask: MaskNow): MaskRow[] =>
  rowsOf(mask, mask.invert, []);

/** Whether a row is of a mask still, and which: by where it is and what it does. */
export const rowAt = (
  mask: MaskNow,
  { path, role }: Pick<MaskRow, 'path' | 'role'>,
): MaskRow | undefined =>
  maskRows(mask).find(
    (row) =>
      (row.role === 'edge') === (role === 'edge') &&
      row.path.join() === path.join(),
  );

/* ---------- changing it ---------- */

/** What the first part that is on does: `hides` when what it does is take something away, so there has to be something. */
function startsAs(level: Level, turned: boolean): 'hides' | 'shows' | null {
  const group = groupOf(level);
  for (const [index, part] of level.parts.entries()) {
    if (part.off) continue;
    if (group && index === 0) {
      if (startsAs(levelOf(group.area), turned)) return 'shows';
      continue;
    }
    if (part.shape.kind === 'paint' && part.shape.over) {
      const [stroke] = part.shape.strokes;
      return stroke && stroke.erase !== turned ? 'hides' : 'shows';
    }
    return readPart(part, turned).op === 'add' ? 'shows' : 'hides';
  }
  return null;
}

/** Whether a level's first part that is on is what others were kept in: that starts from nothing, whatever way round. */
const startsInGroup = (level: Level, turned: boolean): boolean => {
  const group = groupOf(level);
  return !!group && startsAs(levelOf(group.area), turned) !== null;
};

/** Parts that start from what their first one needs: all of the picture where it takes something away. */
function restarted(level: Level, turned: boolean): Level {
  const group = groupOf(level);
  const parts = group
    ? [
        {
          ...level.parts[0],
          shape: {
            ...group,
            area: withLevel(group.area, restarted(levelOf(group.area), turned)),
          },
        },
        ...level.parts.slice(1),
      ]
    : level.parts;
  const made = { parts };
  const start = startsAs(made, turned);
  const all =
    start !== null &&
    !startsInGroup(made, turned) &&
    (start === 'hides') !== turned;
  return all ? { parts, shown: true } : made;
}

/** An area with other parts. */
function withLevel({ shown: _, ...area }: Area, level: Level): Area {
  return { ...area, ...levelOf(level) };
}

/** A mask with other parts, started as they need. */
const withParts = (mask: MaskNow, level: Level): MaskNow => {
  const { shown: _, ...rest } = mask;
  const made = restarted(level, mask.invert);
  return {
    ...rest,
    ...levelOf(made),
    is: made.parts.length ? 'parts' : 'none',
  };
};

/** The level a path's last step is in, changed by `change`; null when it isn't there or that leaves it. */
function changeLevel(
  level: Level,
  path: readonly number[],
  change: (level: Level, index: number) => Level | null,
): Level | null {
  const [at, ...more] = path;
  if (at === undefined || !level.parts[at]) return null;
  if (!more.length) return change(level, at);
  const group = at === 0 ? groupOf(level) : null;
  const inner = group && changeLevel(levelOf(group.area), more, change);
  if (!group || !inner) return null;
  const rest = level.parts.slice(1);
  // Nothing left of what its edge was refined on: the edge goes with it.
  if (!inner.parts.length) return { ...level, parts: rest };
  return {
    ...level,
    parts: [
      {
        ...level.parts[0],
        shape: { ...group, area: withLevel(group.area, inner) },
      },
      ...rest,
    ],
  };
}

const replaced = (level: Level, index: number, part: AreaPart): Level => ({
  ...level,
  parts: level.parts.map((each, at) => (at === index ? part : each)),
});

/** What of a row a change says; the rest stays. */
export type RowChange = {
  op?: AreaOp;
  off?: boolean;
  /** Its shape, without its own soft edge; of an edge, what it refines and what of it. */
  shape?: AreaShape;
  soft?: number;
};

/** A row of a mask changed; null when it isn't there. */
export function withRow(
  mask: MaskNow,
  { path, role }: Pick<MaskRow, 'path' | 'role'>,
  change: RowChange,
): MaskNow | null {
  const turned = mask.invert;
  const level = changeLevel(mask, path, (level, index) => {
    const part = level.parts[index];
    if (role === 'edge') {
      const group = index === 0 ? groupOf(level) : null;
      if (!group) return null;
      const { bare, ...shape } =
        change.shape?.kind === 'area'
          ? { ...change.shape, bare: group.bare }
          : group;
      const off = change.off ?? !!bare;
      return replaced(level, index, {
        ...part,
        shape: {
          ...shape,
          ...(off ? { bare: true as const } : {}),
        },
      });
    }
    const now = readPart(part, turned);
    const off = change.off ?? now.off;
    if (isBrush(part.shape)) {
      const { off: _, ...kept } = part;
      return replaced(level, index, off ? { ...kept, off: true } : kept);
    }
    const shape = softened(change.shape ?? now.shape, change.soft ?? now.soft);
    return replaced(
      level,
      index,
      writePart(
        change.op ?? now.op,
        // One that was all but a shape is all but the changed one.
        now.outside ? outsideOf(shape) : shape,
        turned,
        off,
      ),
    );
  });
  return level && withParts(mask, level);
}

/** A mask without a row: an edge gone, what it refined is as it was before. */
export function withoutRow(
  mask: MaskNow,
  { path, role }: Pick<MaskRow, 'path' | 'role'>,
): MaskNow | null {
  const level = changeLevel(mask, path, (level, index) => {
    const rest = level.parts.filter((_, at) => at !== index);
    if (role !== 'edge') return { ...level, parts: rest };
    const group = index === 0 ? groupOf(level) : null;
    return (
      group && {
        ...level,
        ...levelOf(group.area),
        parts: [...group.area.parts, ...rest],
      }
    );
  });
  return level && withParts(mask, level);
}

/** A mask with nothing in it any more: all of the layer shows, or a cutout keeps all of the photo. */
export const emptied = (mask: MaskNow): MaskNow => ({
  ...mask,
  parts: [],
  shown: undefined,
  feather: 0,
  invert: false,
  off: false,
  is: 'none',
});

/** A mask with a part more at its end, combined as `op` shows. */
export const withPart = (
  mask: MaskNow,
  op: AreaOp,
  shape: AreaShape,
): MaskNow =>
  withParts(mask, {
    ...levelOf(mask),
    parts: [...mask.parts, writePart(op, shape, mask.invert)],
  });

/** A stroke on a mask: where it goes, how wide and soft (0–100), how much of what is there it takes, whether it reaches only like colors, and whether it hides. */
export type MaskStroke = Pick<
  Stroke,
  | 'size'
  | 'points'
  | 'soft'
  | 'cover'
  | 'autoMask'
  | 'autoMaskUnder'
  | 'sampleOnce'
  | 'contiguous'
> & {
  hide: boolean;
};

/** The brush row a stroke goes on when none is picked: the last part that is on, when it is one. */
function lastBrush(mask: MaskNow): MaskRow | undefined {
  const last = maskRows(mask).findLast((row) => !row.off);
  return last?.role === 'brush' ? last : undefined;
}

/** A mask painted on: on the brush row `row`, or, without one, over all of it. Null when that row isn't one. */
export function withStroke(
  mask: MaskNow,
  { hide, ...stroke }: MaskStroke,
  row?: Pick<MaskRow, 'path' | 'role'>,
): MaskNow | null {
  const kept: Stroke = { ...stroke, erase: hide !== mask.invert };
  const on = row ? rowAt(mask, row) : lastBrush(mask);
  if (row && on?.role !== 'brush') return null;
  if (!on) {
    return withParts(mask, {
      ...levelOf(mask),
      parts: [
        ...mask.parts,
        { op: 'add', shape: { kind: 'paint', strokes: [kept], over: true } },
      ],
    });
  }
  const level = changeLevel(mask, on.path, (level, index) => {
    const part = level.parts[index];
    return part.shape.kind === 'paint'
      ? replaced(level, index, {
          ...part,
          shape: { ...part.shape, strokes: [...part.shape.strokes, kept] },
        })
      : null;
  });
  return level && withParts(mask, level);
}

/* ---------- writing it down ---------- */

/** A mask of one part as the kind of mask that is, which a vector file and a clip know; null for any other. */
function simpleValues(mask: MaskNow): Record<string, unknown> | null {
  const [part, ...more] = mask.parts;
  if (more.length || !part || part.op !== 'add' || part.off || mask.shown) {
    return null;
  }
  const { shape, soft } = softOf(part.shape);
  if (soft && mask.feather) return null;
  const maskFeather = soft || mask.feather;
  switch (shape.kind) {
    case 'layer':
      return {
        mask: 'layer',
        maskLayer: shape.id,
        maskLuminance: false,
        maskFeather,
      };
    case 'rect':
      return { mask: 'rect', maskArea: shape.rect, maskFeather };
    case 'ellipse':
      return shape.antialias === false
        ? null
        : { mask: 'ellipse', maskArea: shape.rect, maskFeather };
    case 'lasso':
      return shape.antialias === false
        ? null
        : { mask: 'path', maskPath: shape.path, maskFeather };
    default:
      return null;
  }
}

/** The values of a step that has no mask. */
export const NO_MASK = {
  mask: 'none',
  maskLayer: '',
  maskSelection: null,
  maskFeather: 0,
  maskInvert: false,
  maskDensity: 100,
} as const;

/** Whether a mask is the step's as it is kept but for its being off. */
function sameBut(step: Step, { stepId: _, place, off: __, ...mask }: MaskNow) {
  const kept =
    place === 'mask' ? maskIn(stepLayers(step)?.[0]?.props ?? {}) : null;
  if (!kept) return false;
  const { off: ___, ...was } = kept;
  return stableStringify(was) === stableStringify(mask);
}

/** A step's values with a mask as it is now. */
export function maskedValues(step: Step, mask: MaskNow): Step['values'] {
  const { maskOff: off, ...values } = step.values;
  // Switched off or on, all else of it is as it was written.
  if (mask.off !== (off === true) && sameBut(step, mask)) {
    return mask.off ? { ...values, maskOff: true } : values;
  }
  if (mask.place === 'keep') {
    const kept =
      mask.is === 'none' ? { parts: [], shown: true as const } : mask;
    return {
      ...values,
      keep: normalizeArea(
        areaOf(
          kept,
          mask.is === 'none'
            ? {}
            : { feather: mask.feather, invert: mask.invert },
        ),
      ),
    };
  }
  if (mask.is !== 'parts') return { ...values, ...NO_MASK };
  return {
    ...values,
    ...(simpleValues(mask) ?? {
      mask: 'area',
      maskSelection: normalizeArea(areaOf(mask)),
      maskFeather: mask.feather,
    }),
    maskInvert: mask.invert,
    maskDensity: mask.density ?? 100,
    ...(mask.off ? { maskOff: true } : {}),
  };
}

/** The step's mask as `mask` says, as an edit, with whatever `more` of its values; `key`: changes one after another are one undo. Null when it isn't there, or is locked. */
export function maskEdit(
  photo: PhotoDocument,
  mask: MaskNow,
  label: string,
  { key, more }: { key?: string; more?: Step['values'] } = {},
): Edit<string> | null {
  const step = photo.steps.find(({ id }) => id === mask.stepId);
  if (!step || isStepLocked(photo, step)) return null;
  const values = { ...maskedValues(step, mask), ...more };
  return {
    label,
    steps: photo.steps.map((each) =>
      each === step ? { ...step, values } : each,
    ),
    selection: photo.selection,
    ...(key ? { key } : {}),
    result: step.id,
  };
}

/** A shape as a mask keeps it, made valid; null when it can't be. */
export const partShape = (value: unknown): AreaShape | null =>
  normalizeAreaShape(value);

/** Every part of a mask on: all of the picture. */
export const ALL_SHAPE: AreaShape = { kind: 'rect', rect: WHOLE };

/* ---------- a mask as a selection ---------- */

/** All a mask shows as one area, as a selection would have it; null for a layer that has none, and for a model's cutout. */
export const maskArea = (mask: MaskNow): Area | null =>
  mask.is === 'parts'
    ? normalizeArea(
        areaOf(mask, { feather: mask.feather, invert: mask.invert }),
      )
    : null;

/** The row whose edge refining goes on with: the one picked, or the last, when that is one. */
export const edgeRow = (
  mask: MaskNow,
  picked?: Pick<MaskRow, 'path' | 'role'> | null,
): MaskRow | null => {
  const row = picked ? rowAt(mask, picked) : maskRows(mask).at(-1);
  return row?.role === 'edge' ? row : null;
};

/**
 * What a mask's edge is refined on, as a selection with that edge: the row
 * `edgeRow` says, else all there is of it by now.
 */
export function refinedArea(
  mask: MaskNow,
  picked?: Pick<MaskRow, 'path' | 'role'> | null,
): Area | null {
  if (mask.is !== 'parts') return null;
  const row = edgeRow(mask, picked);
  return normalizeArea(
    row?.shape.kind === 'area'
      ? { ...row.shape.area, invert: mask.invert }
      : areaOf(mask, { invert: mask.invert }),
  );
}

/** A mask with what `refinedArea` gave of it as `area` has it now: its edge the row it was, or one more; none, and what it was refined on is as before. */
export function withRefined(
  mask: MaskNow,
  picked: Pick<MaskRow, 'path' | 'role'> | null | undefined,
  area: Area,
): MaskNow | null {
  const { invert: _, ...kept } = area;
  const own: Area = { ...kept, invert: false };
  const row = edgeRow(mask, picked);
  if (!row) return withParts(mask, contentOf(own).level);
  return own.modify?.length || own.feather
    ? withRow(mask, row, { shape: { kind: 'area', area: own }, off: false })
    : withoutRow(mask, row);
}

/**
 * The strokes that make `now` of `before`, painted over all of it: what is
 * painted on a picture of the one shows the other. `before` null: nothing
 * of the layer, or all of it, as the first of them needs. Null when it
 * changed otherwise.
 */
export function strokesSince(
  before: Area | null,
  now: Area,
): { from: 'all' | 'nothing' | 'before'; strokes: Stroke[] } | null {
  const last = now.parts.at(-1)?.shape;
  if (last?.kind !== 'paint' || !last.over || now.parts.at(-1)?.off) {
    return null;
  }
  const rest = now.parts.slice(0, -1);
  const { strokes } = last;
  const shown = (turned: boolean): Stroke[] =>
    // Drawn on what shows, not on what is kept of an inverted one.
    turned ? strokes.map((each) => ({ ...each, erase: !each.erase })) : strokes;
  if (now.feather || now.modify?.length) return null;
  if (!before) {
    return rest.length
      ? null
      : {
          from: !!now.shown !== now.invert ? 'all' : 'nothing',
          strokes: shown(now.invert),
        };
  }
  const { parts, ...as } = before;
  const { parts: _, ...is } = now;
  if (stableStringify(as) !== stableStringify(is)) return null;
  const painted = parts.at(-1)?.shape;
  const more = parts.length === now.parts.length;
  if (stableStringify(parts.slice(0, rest.length)) !== stableStringify(rest)) {
    return null;
  }
  if (!more) {
    return parts.length === rest.length
      ? { from: 'before', strokes: shown(now.invert) }
      : null;
  }
  if (painted?.kind !== 'paint' || !painted.over) return null;
  const known = painted.strokes.length;
  return known <= strokes.length &&
    stableStringify(strokes.slice(0, known)) ===
      stableStringify(painted.strokes)
    ? { from: 'before', strokes: shown(now.invert).slice(known) }
    : null;
}
