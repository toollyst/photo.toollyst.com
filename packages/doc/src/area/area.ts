import {
  type Affine,
  type AnswerJob,
  type Area,
  type AreaAsk,
  type AreaDraw,
  type AreaJob,
  type AreaModify,
  type AreaModifyJob,
  type AreaOp,
  type AreaPart,
  type AreaShape,
  type AreaShapeJob,
  type AreaTransform,
  AS_OPENED,
  changeLooks,
  type FormValues,
  isAreaKept,
  isVectorArea,
  MASK_PROPS,
  mapArea,
  mapPath,
  newAreaModify,
  newAreaShape,
  normalizeArea,
  normalizeProps,
  type Outline,
  type PathData,
  type PathOp,
  type Rect,
  type Sampled,
  type Size,
  type StepJob,
  type Stroke,
  shapeLooks,
  shapePath,
  transformArea,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import type { PhotoPorts } from '../flows';
import { aloneJobs, jobOf } from '../jobs';
import { drawsOwn, takesFringe } from '../layers/draws';
import { addLayer, nextLayerName } from '../layers/layers';
import { placePath } from '../layers/place';
import { maskStepOf } from '../mask/clip';
import { keepsMask, maskedValues, maskIn } from '../mask/mask-parts';
import { WHOLE } from '../mask/mask-pixels';
import {
  BOARD_TOOL,
  boardOf,
  groupSpan,
  inGroup,
  parentOf,
  RAW_TOOL,
  stepIndex,
  stepZone,
  zoneSpans,
} from '../read';
import { type Baked, type BakePlan, BITMAP_TOOL } from '../retouch/bake';
import { areaBox } from './area-box';
import { drawnArea, drawnAs, WHOLE_AREA } from './area-drawn';
import { asKept, piecesOf } from './area-kept';

/*
 * Area selections (the model is the engine's `Area`): making and combining
 * them, softening and inverting, and using them, as pure edits around the
 * render worker. The area lives in the photo's document, apart from the
 * output, and undo takes it back like any change.
 *
 * Using one goes the way of its shapes. Outlines only (rectangles,
 * ellipses, lassos) become one vector path through paper.js (`areaPath`,
 * the caller hands in the combining): a vector mask, a filled path layer.
 * Anything else (subject, color, a layer's shape, a soft edge) is drawn by
 * the worker as pixels: a mask kept as an asset (`areaJob` → the worker's
 * `area`), or baked (`erasePlan`, `copyPlan` → the worker's `bake`).
 */

/** In place of the selection, or added to, taken from or intersected with it. */
export type AreaChange = 'replace' | AreaOp;

/** What a change of the selection is called. */
export const CHANGE_LABELS: Record<AreaChange, string> = {
  replace: 'Select',
  add: 'Add to selection',
  subtract: 'Subtract from selection',
  intersect: 'Intersect with selection',
};

/** An edit of the area alone: the steps stay as they are. Its result is true. */
export const areaEdit = (
  photo: PhotoDocument,
  label: string,
  area: Area | null,
): Edit<true> => ({
  label,
  steps: photo.steps,
  selection: photo.selection,
  area,
  result: true,
});

/**
 * A document an area is of: the photo, whose selection looks at all that
 * shows, or, with `below`, the mask of that step taken for its selection
 * (`mask-doc.ts`), which looks at what shows under the step.
 */
type Looked = Pick<PhotoDocument, 'steps' | 'groups' | 'drawn'> & {
  below?: string;
};

/** How many of the photo's steps, from its first, make the picture an area is on: all that shows, before export settings, or all under the layer whose mask it is. */
export function shownEnd({
  steps,
  below,
}: Pick<PhotoDocument, 'steps'> & { below?: string }): number {
  const at = below ? steps.findIndex((step) => step.id === below) : -1;
  return at < 0 ? zoneSpans({ steps }).layer[1] : at;
}

/** Changes of a selection, by name: the rest are shapes. */
const isChange = (value: AreaShape | AreaModify): value is AreaModify =>
  value.kind in MODIFY_LABELS;

/** Whether a shape or change looks at the picture: an edge only where it is found again. */
const looksAt = (value: AreaShape | AreaModify): boolean =>
  isChange(value) ? changeLooks(value) : shapeLooks(value);

/** `value` with what each shape and change in it that looks at the picture looks at, itself or kept whole inside it, as `seen` says. */
function mapLooking<T extends AreaShape | AreaModify>(
  value: T,
  seen: (at: Sampled) => Sampled,
): T {
  switch (value.kind) {
    case 'area':
      // What it came to is of the same picture, whatever it is told by.
      return drawnAs(value, mapLooks(value.area, seen), (drawn) => drawn) as T;
    case 'moved':
      return { ...value, area: mapLooks(value.area, seen) };
    case 'calc':
      return {
        ...value,
        source: mapLooks(value.source, seen),
        onto: mapLooks(value.onto, seen),
      };
  }
  if (!looksAt(value)) return value;
  const { from, upTo, without, ...rest } = value as T & Sampled;
  const at = {
    ...(from ? { from } : {}),
    ...(upTo ? { upTo } : {}),
    ...(without ? { without } : {}),
  };
  return { ...rest, ...seen(at) } as T;
}

const mapLooks = (area: Area, seen: (at: Sampled) => Sampled): Area => ({
  ...area,
  parts: area.parts.map((part) => ({
    ...part,
    shape: mapLooking(part.shape, seen),
  })),
  ...(area.modify
    ? { modify: area.modify.map((change) => mapLooking(change, seen)) }
    : {}),
});

/**
 * A shape or change that looks at the picture (Subject, Color, Color Range,
 * Focus Area, Quick Selection, Grow, Similar, Refine) looking at it as it
 * shows now: up to the top layer on it, or the photo alone when there is
 * none, so layers added later (a fill of the selection) leave it be. So do
 * those of a selection kept whole inside it (all but the subject).
 */
export function sampledNow<T extends AreaShape | AreaModify>(
  photo: PhotoDocument & { below?: string },
  shape: T | null,
): T | null {
  // A mask looks at what is under its layer, whatever that is by then.
  if (!shape || photo.below) return shape;
  return mapLooking(shape, lookingNow(photo));
}

/** What looks at the picture there is now goes on looking at it: up to its top layer, or the photo alone. */
function lookingNow(photo: Pick<PhotoDocument, 'steps'> & { below?: string }) {
  const top = photo.steps[shownEnd(photo) - 1];
  const upTo = top && isLayerOnPhoto(top) ? top.id : AS_OPENED;
  return (at: Sampled): Sampled => (at.from || at.upTo ? at : { ...at, upTo });
}

/** What a mask of step `below` shows as a selection: what of it looks at the picture goes on looking at what is under that step. */
export const selectionOf = (
  photo: Pick<PhotoDocument, 'steps'>,
  below: string,
  area: Area,
): Area => mapLooks(area, lookingNow({ ...photo, below }));

/**
 * The selection and the saved ones of `photo` once steps `ids` were put in
 * (`steps`, with them): one that looks at a picture they are in under it
 * goes on without them, so what was done with a selection doesn't change
 * what is selected. What of them changes, as an edit has it.
 */
export function unseenBy(
  photo: Pick<PhotoDocument, 'area' | 'channels'>,
  steps: Step[],
  ids: readonly string[],
): Pick<Edit, 'area' | 'channels'> {
  const seen = (at: Sampled): Sampled => {
    if (at.from) return at;
    const all = stepsSeen({ steps }, at) ?? steps;
    const more = ids.filter((id) => all.some((step) => step.id === id));
    return more.length
      ? { ...at, without: [...(at.without ?? []), ...more] }
      : at;
  };
  const { area, channels } = photo;
  return {
    ...(area ? { area: mapLooks(area, seen) } : {}),
    ...(channels?.length
      ? {
          channels: channels.map((channel) => ({
            ...channel,
            area: mapLooks(channel.area, seen),
          })),
        }
      : {}),
  };
}

/** Whether a step is a layer on the photo: not the photo itself (Camera RAW) nor what frames it. */
const isLayerOnPhoto = (step: Step) =>
  stepZone(step) === 'layer' && step.toolId !== RAW_TOOL;

/**
 * The steps whose result a shape or change looks at (`upTo`, but for those
 * it is `without`), or null for all that shows: its step is gone, or
 * nothing was said (one kept from before). Looked at with no layer on it,
 * the photo is as opened, through every crop and turn there is now,
 * whenever it was made: the layers' frame is theirs, and so is a
 * selection's.
 */
function stepsSeen(
  photo: Pick<PhotoDocument, 'steps'> & { below?: string },
  { upTo, without = [] }: Sampled,
): Step[] | null {
  const { steps } = photo;
  const end = shownEnd(photo);
  const top = steps.findIndex((step) => step.id === upTo);
  const opened =
    upTo === AS_OPENED || (top >= 0 && !isLayerOnPhoto(steps[top]));
  const seen =
    opened && top < end
      ? steps.slice(0, end).filter((step) => !isLayerOnPhoto(step))
      : top >= 0 && top < end
        ? steps.slice(0, top + 1)
        : steps.slice(0, end);
  const left = without.length
    ? seen.filter((step) => !without.includes(step.id))
    : seen;
  return left.length < end ? left : null;
}

/**
 * Selects a shape: in place of the selection, or combined with it. A
 * selection that was softened or inverted is kept whole inside the new one,
 * so the shape is added to what showed. Null when nothing changes (taking
 * from or intersecting with no selection).
 */
export function selectArea(
  photo: PhotoDocument,
  shape: AreaShape,
  change: AreaChange = 'replace',
): Edit<true> | null {
  const normal = sampledNow(photo, newAreaShape(shape));
  if (!normal) return null;
  const now = photo.area;
  if (!now && change !== 'replace' && change !== 'add') return null;
  let parts: Area['parts'];
  if (!now || change === 'replace') parts = [{ op: 'add', shape: normal }];
  else if (now.feather > 0 || now.invert || now.modify?.length) {
    parts = [
      { op: 'add', shape: selectionInside(now) },
      { op: change, shape: normal },
    ];
  } else parts = [...now.parts, { op: change, shape: normal }];
  const area = normalizeArea({
    parts,
    feather: 0,
    invert: false,
    // What color it loses is the whole's, whatever is added to it.
    decontaminate: change === 'replace' ? 0 : now?.decontaminate,
  });
  return area
    ? askedNow(photo, normal, areaEdit(photo, CHANGE_LABELS[change], area))
    : null;
}

/** A selection asked for now, where the picture tells it: found in the photo as it is, not what the same came to before. */
function askedNow<Made extends Edit<unknown>>(
  photo: PhotoDocument,
  shape: AreaShape,
  edit: Made,
): Made {
  const { drawn, channels = [] } = photo;
  if (!drawn) return edit;
  const saved = new Set(
    channels.flatMap(({ area }) => piecesOf(area)).map(({ name }) => name),
  );
  const asked = new Set(
    piecesOf({ parts: [{ op: 'add', shape }], feather: 0, invert: false })
      .map(({ name }) => name)
      .filter((name) => !saved.has(name)),
  );
  const left = drawn.filter(({ of }) => !asked.has(of));
  return left.length < drawn.length ? { ...edit, drawn: left } : edit;
}

/** A selection kept whole inside another, which has the color it loses. */
export const selectionInside = ({
  decontaminate: _,
  ...area
}: Area): AreaShape => ({
  kind: 'area',
  area,
});

/** The shorter side of a picture, 0 when it isn't known. */
export const shortOf = (frame: Size | undefined) =>
  frame ? Math.min(frame.width, frame.height) : 0;

const MODIFY_LABELS: Record<AreaModify['kind'], string> = {
  expand: 'Expand selection',
  contract: 'Contract selection',
  border: 'Border selection',
  smooth: 'Smooth selection',
  grow: 'Grow selection',
  similar: 'Select similar',
  refine: 'Refine edge',
  hair: 'Find hair',
  edge: 'Refine edge',
};

/**
 * Changes the selection as a whole (Select › Modify, Grow, Similar, Select
 * and Mask), after what changed it before. A selection already softened or
 * inverted is kept whole inside the changed one, so the change works on
 * what showed. Null without a selection.
 */
export function modifyArea(
  photo: PhotoDocument,
  change: AreaModify,
  frame?: Size,
): Edit<true> | null {
  const now = photo.area;
  const normal = sampledNow(photo, newAreaModify(change, shortOf(frame)));
  if (!now || !normal) return null;
  const whole = now.feather > 0 || now.invert;
  const area = normalizeArea(
    whole
      ? {
          parts: [{ op: 'add', shape: selectionInside(now) }],
          feather: 0,
          invert: false,
          modify: [normal],
          decontaminate: now.decontaminate,
        }
      : { ...now, modify: [...(now.modify ?? []), normal] },
  );
  return area ? areaEdit(photo, MODIFY_LABELS[normal.kind], area) : null;
}

/** Where Edit › Stroke draws: inside the selection's edge, across it, or outside. */
export type StrokeLocation = 'inside' | 'center' | 'outside';

/**
 * The band Photoshop's Edit › Stroke paints along a selection's edge,
 * `width` (% of the picture's shorter side) wide: inside it, centered on
 * it, or outside it. A selection of its own (made of the one given, grown
 * and shrunk), for the fill to paint.
 */
export function strokeBand(
  area: Area,
  width: number,
  location: StrokeLocation = 'center',
): Area {
  const changed = (kind: 'expand' | 'contract', amount: number): Area =>
    amount > 0
      ? {
          parts: [{ op: 'add', shape: { kind: 'area', area } }],
          feather: 0,
          invert: false,
          modify: [{ kind, amount }],
        }
      : area;
  const [outer, inner] =
    location === 'inside'
      ? [area, changed('contract', width)]
      : location === 'outside'
        ? [changed('expand', width), area]
        : [changed('expand', width / 2), changed('contract', width / 2)];
  return {
    parts: [
      { op: 'add', shape: { kind: 'area', area: outer } },
      { op: 'subtract', shape: { kind: 'area', area: inner } },
    ],
    feather: 0,
    invert: false,
  };
}

/** Selects everything but the selection (with none, nothing changes). */
export function invertArea(photo: PhotoDocument): Edit<true> | null {
  const now = photo.area;
  return now
    ? areaEdit(photo, 'Invert selection', { ...now, invert: !now.invert })
    : null;
}

/**
 * Moves, scales, turns or slants the selection's edge (Select › Transform
 * Selection), not the pixels in it, on a picture `frame` big. Outlines stay
 * outlines; anything else moves as a whole. Null without a selection or
 * when nothing changes.
 */
export function transformSelection(
  photo: PhotoDocument,
  transform: AreaTransform,
  frame: Size,
): Edit<true> | null {
  const now = photo.area;
  const area = now ? transformArea(now, transform, frame) : null;
  return area ? areaEdit(photo, 'Transform selection', area) : null;
}

/**
 * The selection as `from` was, through a map of 0–1 of the picture: a hand's
 * moves add up in the map, and what it is drawn from is rounded once. Null
 * without a selection.
 */
export function mapSelection(
  photo: PhotoDocument,
  from: Area,
  matrix: Affine,
): Edit<true> | null {
  const area = photo.area ? mapArea(from, matrix) : null;
  return area ? areaEdit(photo, 'Transform selection', area) : null;
}

/**
 * The selection pushed by `by` pixels (whole ones) of a picture `frame`
 * big, counted from where it was, `from`: an arrow key pressed on is one
 * undo, and shapes that touch stay together however many times. Null
 * without a selection.
 */
export function nudgeArea(
  photo: PhotoDocument,
  from: Area,
  by: { x: number; y: number },
  frame: Size,
): Edit<true> | null {
  if (!photo.area) return null;
  const moved = transformArea(
    from,
    { x: by.x / frame.width, y: by.y / frame.height },
    frame,
  );
  return {
    ...areaEdit(photo, 'Move selection', moved ?? from),
    key: 'area:nudge',
  };
}

/** Selects nothing. */
export const clearArea = (photo: PhotoDocument): Edit<true> | null =>
  photo.area ? areaEdit(photo, 'Deselect', null) : null;

/** Selects what was selected before nothing was (Photoshop's Reselect). */
export const selectAgain = (
  photo: PhotoDocument,
  area: Area,
): Edit<true> | null => (photo.area ? null : areaEdit(photo, 'Reselect', area));

/* ---------- drawing it ---------- */

/** A shape or change with what it looks at as steps (`SampledJob`). */
type Looking<T> = T extends unknown
  ? Omit<T, keyof Sampled> & { jobs?: StepJob[]; under?: StepJob[] }
  : never;

/** The layer a shape or change looks at, drawn alone: as it shows, or, where it is the masked layer itself, what it draws before its mask. */
const fromJobs = (photo: Looked, from: string): StepJob[] =>
  aloneJobs(photo, from, {
    unmixed: !!photo.below && maskStepOf(photo, from)?.id === photo.below,
  });

/** What a shape or change looks at, as steps for the worker. */
function lookingJob<T extends Sampled>(photo: Looked, shape: T): Looking<T> {
  const { from, upTo, without, ...rest } = shape;
  if (from) return { ...rest, jobs: fromJobs(photo, from) } as Looking<T>;
  // The picture as it showed when selected, while layers came since.
  const seen = stepsSeen(photo, { upTo, without });
  return (
    seen ? { ...rest, under: seen.map((step) => jobOf(photo, step)) } : rest
  ) as Looking<T>;
}

/** An ask of the picture a shape looks at (`sampledNow` first), as the render worker takes it. */
export const answerJob = (
  photo: Looked,
  ask: AreaAsk,
  { from, upTo, without }: Sampled,
): AnswerJob => ({
  ask,
  look: lookingJob(photo, { from, upTo, without }),
  shown: visibleJobs(photo),
});

/** An ask of the picture as it shows now: what a shape selected now looks at. */
export const askNow = (photo: PhotoDocument, ask: AreaAsk): AnswerJob =>
  answerJob(
    photo,
    ask,
    sampledNow<AreaShape>(photo, { kind: 'subject' }) as Sampled,
  );

function shapeJob(photo: Looked, shape: AreaShape): AreaShapeJob {
  switch (shape.kind) {
    case 'layer':
      return { kind: 'layer', jobs: aloneJobs(photo, shape.id) };
    case 'subject':
    case 'sky':
    case 'people':
    case 'object':
    case 'named':
    case 'depth':
    case 'color':
    case 'range':
    case 'focus':
    case 'quick':
    case 'channel':
      return lookingJob(photo, shape);
    case 'area':
      return { kind: 'area', area: drawOf(photo, shape.area) };
    case 'moved':
      return { ...shape, area: drawOf(photo, shape.area) };
    case 'calc':
      return {
        ...shape,
        source: drawOf(photo, shape.source),
        onto: drawOf(photo, shape.onto),
      };
    case 'rect':
    case 'ellipse':
    case 'lasso':
    case 'linear':
    case 'radial':
    case 'pixels':
      return shape;
    case 'paint': {
      // On a layer that draws something they look at that, before its mask.
      const own = shape.strokes.some(
        ({ autoMask, autoMaskUnder }) =>
          autoMask !== undefined && !autoMaskUnder,
      );
      const step = own && photo.steps.find((each) => each.id === photo.below);
      return step && drawsOwn(photo, step)
        ? { ...shape, jobs: fromJobs(photo, step.id) }
        : shape;
    }
  }
}

function modifyJob(photo: Looked, change: AreaModify): AreaModifyJob {
  switch (change.kind) {
    case 'grow':
    case 'similar':
    case 'refine':
    case 'hair':
      return lookingJob(photo, change);
    case 'edge': {
      if (changeLooks(change)) return lookingJob(photo, change);
      const { from: _, upTo: __, without: ___, ...edge } = change;
      return edge;
    }
    default:
      return change;
  }
}

const drawOf = (photo: Looked, as: Area): AreaDraw => {
  const area = asKept(drawnArea(as) ?? WHOLE_AREA, photo.drawn);
  return {
    parts: area.parts.map(({ op, shape }) => ({
      op,
      shape: shapeJob(photo, shape),
    })),
    feather: area.feather,
    invert: area.invert,
    ...(area.modify?.length
      ? { modify: area.modify.map((change) => modifyJob(photo, change)) }
      : {}),
  };
};

/**
 * The steps whose result is the picture as it shows, before export
 * settings: what an area sits on, and what a trace looks at.
 */
export const visibleJobs = (photo: Looked) =>
  photo.steps.slice(0, shownEnd(photo)).map((step) => jobOf(photo, step));

/**
 * The area as the render worker draws it (its `area` request, or a bake's
 * `area`): on the picture as it shows, layers and all, before export
 * settings. Null without an area.
 */
export function areaJob(
  photo: Looked & Pick<PhotoDocument, 'area'>,
  area: Area | undefined = photo.area,
): AreaJob | null {
  return area ? { ...drawOf(photo, area), under: visibleJobs(photo) } : null;
}

/**
 * What a picture of `area` is made of: its shapes, and what they look at
 * with the values it has now, by what it is (a layer alone, the picture
 * up to a step, all that shows). The same, the picture is the same (on a
 * canvas of the same size); layers it doesn't look at may change.
 */
export function areaLooks(
  photo: Looked,
  area: Area,
): { area: Area; at: Record<string, StepJob[]> } {
  const at: Record<string, StepJob[]> = {};
  const shown = () => photo.steps.slice(0, shownEnd(photo));
  const alone = (id: string) => {
    at[`layer ${id}`] ??= fromJobs(photo, id);
  };
  const look = (each: AreaShape | AreaModify) => {
    if (!looksAt(each)) return;
    const { from, upTo, without } = each as Sampled;
    if (from) return alone(from);
    // All that shows is that by any name it was looked at.
    const name = [
      upTo ? `up to ${upTo}` : 'all',
      ...(without ? [`without ${without.join(' ')}`] : []),
    ].join(' ');
    at[name] ??= (stepsSeen(photo, { upTo, without }) ?? shown()).map((step) =>
      jobOf(photo, step),
    );
  };
  const visit = (each: Area) => {
    each.modify?.forEach(look);
    for (const { shape } of each.parts) {
      switch (shape.kind) {
        case 'layer':
          alone(shape.id);
          break;
        case 'area':
        case 'moved':
          visit(shape.area);
          break;
        case 'calc':
          visit(shape.source);
          visit(shape.onto);
          break;
        default:
          look(shape);
      }
    }
  };
  visit(area);
  return { area, at };
}

/** An area with the pictures there are of it in place of what they are of (`area-kept.ts`), at any depth. */
export function areaAsKept(
  photo: Pick<PhotoDocument, 'drawn'>,
  as: Area,
): Area {
  const { drawn } = photo;
  if (!drawn?.length) return as;
  const area = asKept(drawnArea(as) ?? WHOLE_AREA, drawn);
  let same = true;
  const within = (each: Area) => {
    const kept = areaAsKept(photo, each);
    if (kept !== each) same = false;
    return kept;
  };
  const parts = area.parts.map((part): AreaPart => {
    const { shape } = part;
    switch (shape.kind) {
      case 'area':
      case 'moved':
        return { ...part, shape: { ...shape, area: within(shape.area) } };
      case 'calc':
        return {
          ...part,
          shape: {
            ...shape,
            source: within(shape.source),
            onto: within(shape.onto),
          },
        };
      default:
        return part;
    }
  });
  return same ? area : { ...area, parts };
}

/** `areaLooks` of what is drawn of it now: what there is a picture of looks at nothing any more. */
export const areaSeen = (photo: Looked, area: Area) =>
  areaLooks(photo, areaAsKept(photo, area));

/*
 * What a flow that uses an area read, for its guard (`guarded`): the
 * selection, and what the area's shapes look at (`areaLooks`: a layer
 * alone, the picture as it showed when they were selected). Not what
 * shows under it now: as for Image Trace, that may change meanwhile.
 */

type Selecting = Pick<PhotoDocument, 'steps' | 'groups' | 'area'>;

/**
 * What `area`, selected on `photo`, looked at when something was asked to
 * be done with it, for a later look at the photo: the steps that were there
 * then. Those put in since, by what was done with a selection too, are none
 * of it: it stays what it was when it was asked.
 */
export function areaAsked(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  area: Area,
): (now: Pick<PhotoDocument, 'steps' | 'groups'>) => StepJob[][] {
  const there = new Set(photo.steps.map(({ id }) => id));
  return (now) => {
    const since = now.steps.flatMap(({ id }) => (there.has(id) ? [] : [id]));
    const as = mapLooks(area, (at) =>
      at.from || !since.length
        ? at
        : { ...at, without: [...(at.without ?? []), ...since] },
    );
    return Object.values(areaLooks(now, as).at);
  };
}

/** A selection as it was made, but for what was put in under it since. */
export const areaAsMade = (area: Area): Area =>
  mapLooks(area, ({ without: _, ...at }) => at);

const looksOf = (photo: Selecting, area: Area | undefined) =>
  area ? areaLooks(photo, area) : null;

/** What using `area` (the selection's when not given) reads of `photo`. */
export const areaReads = (
  photo: Selecting,
  area: Area | undefined = photo.area,
) => ({
  selection: photo.area ?? null,
  drawn: looksOf(photo, area),
});

/** What a bake of `plan`, cut to the selection, reads of `photo`: all of it, but of its area what `areaReads` says. */
export const planReads = (photo: Selecting, plan: BakePlan | null) =>
  plan?.area ? { ...plan, area: looksOf(photo, photo.area) } : plan;

/* ---------- as a vector path ---------- */

/** Outlines combined by paper.js (the window loads it; tests use node's). */
export type Combine = (
  op: PathOp,
  outlines: Outline[],
) => PathData | Promise<PathData>;

const box = ({ x, y, width, height }: Rect): PathData => [
  {
    closed: true,
    points: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ],
  },
];

/** An outline shape in pixels of `frame`. */
function outlinePixels(shape: AreaShape, frame: Size): PathData {
  const { width: W, height: H } = frame;
  if (shape.kind === 'lasso') {
    return mapPath(shape.path, ({ x, y }) => ({ x: x * W, y: y * H }));
  }
  if (shape.kind !== 'rect' && shape.kind !== 'ellipse') return [];
  const rect = {
    x: shape.rect.x * W,
    y: shape.rect.y * H,
    width: shape.rect.width * W,
    height: shape.rect.height * H,
  };
  if (shape.kind === 'rect') return box(rect);
  const round = shapePath(
    { shape: 'ellipse', points: 5, depth: 50, radius: 0 },
    rect,
  );
  return mapPath(round, ({ x, y }) => ({
    x: rect.x + x * rect.width,
    y: rect.y + y * rect.height,
  }));
}

const filled = (path: PathData): Outline => ({ path, fillRule: 'nonzero' });

/** The area's outline in pixels, its earlier selections' inversion folded in. */
async function foldPixels(
  area: Area,
  frame: Size,
  combine: Combine,
  inverted: boolean,
): Promise<PathData> {
  let acc: PathData = [];
  for (const { op, shape } of area.parts) {
    const outline =
      shape.kind === 'area'
        ? await foldPixels(shape.area, frame, combine, true)
        : outlinePixels(shape, frame);
    if (!acc.length) {
      // From nothing, only adding gives something.
      if (op === 'add') acc = outline;
      continue;
    }
    acc = await combine(op === 'add' ? 'unite' : op, [
      filled(acc),
      filled(outline),
    ]);
  }
  if (inverted && area.invert) {
    acc = await combine('subtract', [
      filled(box({ x: 0, y: 0, ...frame })),
      filled(acc),
    ]);
  }
  return acc;
}

/**
 * The area as one vector path, in 0–1 units of the picture, filled nonzero:
 * its outlines combined in order by `combine` (paper.js). With `inverted`,
 * the area's own inversion too (a filled path then covers the rest); a
 * mask keeps it as its own Invert instead. The soft edge is the caller's.
 * Null when a shape isn't an outline (subject, color, a layer); empty when
 * nothing is left.
 */
export async function areaPath(
  area: Area,
  frame: Size,
  combine: Combine,
  { inverted = false }: { inverted?: boolean } = {},
): Promise<PathData | null> {
  if (!isVectorArea(area)) return null;
  const pixels = await foldPixels(area, frame, combine, inverted);
  return mapPath(
    pixels.filter((subpath) => subpath.points.length > 1),
    ({ x, y }) => ({ x: x / frame.width, y: y / frame.height }),
  );
}

/* ---------- using it ---------- */

/**
 * A region of the picture as a mask takes it, the one way every edit that
 * uses a region gets it (a selection made a mask, filled, or removed by
 * content-aware fill): a shape a mask has, a vector path, brush strokes,
 * what a model finds, or pixels. `feather` is the soft edge (% of the
 * shorter side) and `invert` takes everything else.
 */
export type AreaMask =
  | { kind: 'rect' | 'ellipse'; rect: Rect; feather: number; invert: boolean }
  /** In 0–1 units of the picture, without the area's own inversion. */
  | { kind: 'path'; path: PathData; feather: number; invert: boolean }
  /** Strokes painted in 0–1 units of the picture. */
  | { kind: 'brush'; strokes: Stroke[]; feather: number; invert: boolean }
  /** The subject or the background, as the model finds them. */
  | {
      kind: 'subject' | 'background';
      feather: number;
      invert: boolean;
    }
  /** The area as its shapes, drawn by the worker each time: one that looks at nothing on the picture is the same whatever changes. */
  | { kind: 'area'; area: Area }
  /** The area drawn by the worker (an asset over the whole picture), soft edge and all; `bounds`: the box round it. */
  | ({ kind: 'pixels' } & MaskPixels);

/** An area drawn as an asset, one alpha a pixel, and the box (0–1 of the picture) round all of it that shows. */
export type MaskPixels = { assetId: string; bounds?: Rect };

/** The mask an area of one rectangle or ellipse is, needing nothing else. */
export function simpleAreaMask(area: Area): AreaMask | null {
  if (area.parts.length !== 1 || area.modify?.length) return null;
  const [{ op, shape }] = area.parts;
  if (op !== 'add') return null;
  const { feather, invert } = area;
  if (shape.kind === 'rect' || shape.kind === 'ellipse') {
    // A mask of its own kind is always smooth.
    return isVectorArea(area)
      ? { kind: shape.kind, rect: shape.rect, feather, invert }
      : null;
  }
  // A selection painted by hand is a brush mask.
  if (shape.kind === 'paint') {
    return { kind: 'brush', strokes: shape.strokes, feather, invert };
  }
  return null;
}

/** What using an area needs from whoever holds the photo. */
type AreaPorts = Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>;

/**
 * The selection as a mask: one rectangle or ellipse as itself, outlines as
 * a vector path, what looks at nothing on the picture as its shapes, at
 * once, anything else as pixels the worker draws. Null when nothing is
 * selected, or nothing is left of it.
 */
export async function areaMaskFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  tools: AreaPorts,
): Promise<AreaMask | null> {
  const { area } = photo;
  if (!area) return null;
  const simple = simpleAreaMask(area);
  if (simple)
    return 'rect' in simple && isOff(simple.rect) ? rest(area) : simple;
  const path = await areaPath(area, tools.frame, tools.combine);
  if (path) {
    return path.length
      ? { kind: 'path', path, feather: area.feather, invert: area.invert }
      : rest(area);
  }
  return drawnMask(photo, area, tools);
}

/** The area as a mask that is no outline: its shapes, or, where it looks at the picture, pixels. */
async function drawnMask(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  area: Area,
  { frame, maskAsset }: Pick<AreaPorts, 'frame' | 'maskAsset'>,
): Promise<AreaMask | null> {
  if (isAreaKept(area)) {
    if (!areaBox(area, frame)) return null;
    const { decontaminate: _, ...shapes } = area;
    return { kind: 'area', area: shapes };
  }
  const job = areaJob(photo, area);
  const pixels = job ? await maskAsset(job) : null;
  return pixels ? { kind: 'pixels', ...pixels } : null;
}

/** Whether a box is wholly off the picture. */
const isOff = ({ x, y, width, height }: Rect) =>
  x >= 1 || y >= 1 || x + width <= 0 || y + height <= 0;

/** The mask of an area whose shapes hold nothing: all of the picture when it is inverted. */
const rest = ({ invert }: Area): AreaMask | null =>
  invert ? { kind: 'rect', rect: WHOLE, feather: 0, invert: false } : null;

/** The picture in its own 0–1 units: what a path in them is placed on. */
const PICTURE = { width: 1, height: 1 };

/**
 * What fills the selection: a vector path (its inversion folded in) when
 * it is hard-edged outlines, else pixels the worker draws. Null when
 * nothing is selected or left.
 */
export async function areaFillFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  tools: AreaPorts,
): Promise<AreaMask | null> {
  const { area } = photo;
  if (!area) return null;
  if (area.feather === 0) {
    const path = await areaPath(area, tools.frame, tools.combine, {
      inverted: true,
    });
    if (path) {
      return path.length
        ? { kind: 'path', path, feather: 0, invert: false }
        : null;
    }
  }
  return drawnMask(photo, area, tools);
}

/**
 * The edge of the selection as a path in 0–1 units of the picture, its
 * inversion folded in: outlines combined, or found where what the worker
 * draws of it is half in, `within` pixels of it. Null when nothing is
 * selected or left.
 */
export async function areaEdgeFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  tools: Pick<PhotoPorts, 'frame' | 'combine' | 'areaOutline'>,
  within?: number,
): Promise<PathData | null> {
  const { area } = photo;
  if (!area) return null;
  const path = await areaPath(area, tools.frame, tools.combine, {
    inverted: true,
  });
  const job = path ? null : areaJob(photo, area);
  const edge = path ?? (job ? await tools.areaOutline(job, within) : []);
  return edge.length ? edge : null;
}

/** A region as the mask props every maskable layer has (`MASK_PROPS`). */
export function maskValues(mask: AreaMask): FormValues {
  switch (mask.kind) {
    case 'rect':
    case 'ellipse':
      return {
        mask: mask.kind,
        maskArea: mask.rect,
        maskFeather: mask.feather,
        maskInvert: mask.invert,
      };
    case 'path':
      return {
        mask: 'path',
        maskPath: mask.path,
        maskFeather: mask.feather,
        maskInvert: mask.invert,
      };
    case 'brush':
      return {
        mask: 'brush',
        maskStrokes: mask.strokes,
        maskFeather: mask.feather,
        maskInvert: mask.invert,
      };
    case 'subject':
    case 'background':
      return {
        mask: mask.kind,
        maskFeather: mask.feather,
        maskInvert: mask.invert,
      };
    case 'area':
      return {
        mask: 'area',
        maskSelection: mask.area,
        maskFeather: 0,
        maskInvert: false,
      };
    case 'pixels':
      return {
        mask: 'pixels',
        maskImage: mask.assetId,
        maskBounds: mask.bounds ?? WHOLE,
        maskFeather: 0,
        maskInvert: false,
      };
  }
}

/** Mask values with every prop a mask has. */
const normalizeMask = (values: FormValues) =>
  normalizeProps(MASK_PROPS, values) as Record<string, unknown>;

/** The color a new mask takes from along its edge (`maskDecontaminate`): the selection's own, not the mask's before it. */
export const cleanedBy = (
  { values }: Pick<Step, 'values'>,
  decontaminate = 0,
): FormValues =>
  decontaminate || values.maskDecontaminate
    ? { maskDecontaminate: decontaminate }
    : {};

/**
 * Gives layers `ids` (manual layers, or layers by group id) the selection
 * as their mask, in place of the one they had, with the color it loses
 * along its edge (`decontaminate`) where they draw a thing it cuts out
 * (`takesFringe`). One undo; the result is the ids of the steps masked.
 * Null when none can hold a mask.
 */
export function maskWithArea(
  photo: PhotoDocument,
  {
    ids,
    mask,
    decontaminate,
  }: {
    ids: string[];
    /** The same for each, or each step's own. */
    mask: AreaMask | ((step: Step) => AreaMask);
    decontaminate?: number;
  },
): Edit<string[]> | null {
  const targets = new Set(ids.flatMap((id) => maskStepOf(photo, id)?.id ?? []));
  if (!targets.size) return null;
  const masked = (step: Step): FormValues => {
    const values = maskValues(typeof mask === 'function' ? mask(step) : mask);
    if (keepsMask(step)) {
      // The photo's cutout: what it keeps, not where it works.
      const kept = maskIn(normalizeMask(values));
      return kept
        ? {
            ...maskedValues(step, { ...kept, stepId: step.id, place: 'keep' }),
            fringe: decontaminate ?? 0,
          }
        : step.values;
    }
    const { maskOff: _, ...own } = step.values;
    return {
      ...own,
      ...values,
      ...cleanedBy(step, takesFringe(photo, step) ? decontaminate : 0),
    };
  };
  return {
    label: 'Mask from selection',
    steps: photo.steps.map((step) =>
      targets.has(step.id) ? { ...step, values: masked(step) } : step,
    ),
    selection: photo.selection,
    result: [...targets],
  };
}

/** The pattern fill layer. */
const PATTERN_TOOL = 'layer:pattern';

/**
 * What Photoshop's Edit › Fill puts in the selection: a color, or a
 * pattern (a pattern fill layer's values), mixed with `opacity` (0–100)
 * and `blend` as its mode.
 */
export type AreaFill = {
  color?: string;
  pattern?: FormValues;
  /** A pattern of artwork made in this document (`patternsMade`), by its layer's id: how large a repeat is (% of the shorter side), over what. */
  art?: { layer: string; size?: number; background?: string };
  opacity?: number;
  blend?: string;
};

/**
 * Fills a region (`areaFillFor` gives the selection's) with `color` on a
 * new layer on top: a filled path when it is a hard-edged path
 * (Illustrator's side: its points stay editable), else a color fill
 * masked by it. One undo; the result is the new step's id. Null when
 * there is nothing to fill.
 */
export function fillArea(
  photo: PhotoDocument,
  {
    color = '#000000',
    mask,
    pattern,
    art,
    opacity,
    blend,
  }: AreaFill & { mask: AreaMask },
  others: string[] = [],
): Edit<string> | null {
  const top: PhotoDocument = { ...photo, selection: { kind: 'output' } };
  const name = nextLayerName(photo);
  // How it mixes, as the Fill dialog's mode and opacity.
  const mix = {
    ...(opacity === undefined ? {} : { opacity }),
    ...(blend ? { blend } : {}),
  };
  let made: Edit<string> | null;
  if (art) {
    // Shapes repeat artwork: one over all of the picture, showing here.
    if (!photo.groups[art.layer]) return null;
    made = addLayer(
      top,
      {
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
          fillStyle: 'pattern',
          fillPattern: 'art',
          fillPatternArt: art.layer,
          ...(art.size === undefined ? {} : { fillPatternSize: art.size }),
          ...(art.background ? { fillPatternBackground: art.background } : {}),
          strokeWidth: 0,
          ...maskValues(mask),
          ...mix,
        },
        name,
      },
      others,
    );
  } else if (pattern) {
    made = addLayer(
      top,
      {
        toolId: PATTERN_TOOL,
        values: { ...pattern, ...maskValues(mask), ...mix },
        name,
      },
      others,
    );
  } else if (mask.kind === 'path' && !mask.feather && !mask.invert) {
    const drawn = mask.path.filter((subpath) => subpath.points.length > 1);
    if (!drawn.length) return null;
    made = addLayer(
      top,
      {
        toolId: 'layer:path',
        values: {
          ...placePath(drawn, PICTURE),
          fillStyle: 'solid',
          fill: color,
          strokeWidth: 0,
          fillRule: 'nonzero',
          ...mix,
        },
        name,
      },
      others,
    );
  } else {
    made = addLayer(
      top,
      {
        toolId: 'layer:fill',
        values: { color, ...maskValues(mask), ...mix },
        name,
      },
      others,
    );
  }
  return made && { ...made, label: 'Fill selection' };
}

/**
 * A line along the selection's edge (`areaEdgeFor`) on a path layer of its
 * own on top: how wide it is (% of the picture's shorter side), where it
 * goes and its color are the layer's values, and its points a pen's. One
 * undo; the new step's id is the result.
 */
export function strokeArea(
  photo: PhotoDocument,
  {
    edge,
    width,
    color,
    location = 'center',
  }: {
    edge: PathData;
    width: number;
    color: string;
    location?: StrokeLocation;
  },
  others: string[] = [],
): Edit<string> | null {
  const drawn = edge.filter((subpath) => subpath.points.length > 1);
  if (!drawn.length || !(width > 0)) return null;
  const made = addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: 'layer:path',
      values: {
        ...placePath(drawn, PICTURE),
        fillStyle: 'solid',
        fill: 'transparent',
        stroke: color,
        strokeWidth: width,
        strokeAlign: location,
        fillRule: 'nonzero',
      },
      name: nextLayerName(photo),
    },
    others,
  );
  return made && { ...made, label: 'Stroke' };
}

/**
 * What the worker bakes to delete the selection from a Pixels layer: its
 * pixels alone, keeping only what is outside the area. Null without an
 * area, or when `stepId` is not a Pixels layer (rasterize it first).
 */
export function erasePlan(
  photo: PhotoDocument,
  stepId: string,
): BakePlan | null {
  const at = stepIndex(photo, stepId);
  const step = photo.steps[at];
  if (!photo.area || step?.toolId !== BITMAP_TOOL) return null;
  const outside = { ...photo.area, invert: !photo.area.invert };
  return {
    under: photo.steps.slice(0, at).map((each) => jobOf(photo, each)),
    draw: aloneJobs(photo, stepId, { unmixed: true }),
    clear: true,
    area: areaJob(photo, outside) ?? undefined,
  };
}

/**
 * Deletes the selection from a Pixels layer: its pixels become what the
 * worker baked from `erasePlan` (`baked`), moved and mixed as they were;
 * with nothing left (`baked` null) the layer's pixels go. One undo; the
 * result is the Pixels step's id, or null when it went. Of the photo the
 * plan was made of (`eraseFlow` guards it).
 */
export function eraseInArea(
  photo: PhotoDocument,
  { stepId, baked }: { stepId: string; baked: Baked | null },
): Edit<string | null> | null {
  const label = 'Delete in selection';
  if (!baked) {
    return {
      label,
      steps: photo.steps.filter((step) => step.id !== stepId),
      selection: photo.selection,
      result: null,
    };
  }
  return {
    label,
    steps: photo.steps.map((step) =>
      step.id === stepId
        ? {
            ...step,
            values: {
              ...step.values,
              asset: baked.assetId,
              placement: baked.placement,
            },
          }
        : step,
    ),
    selection: photo.selection,
    result: stepId,
  };
}

/**
 * What the worker bakes to copy the selection to a new layer: what shows
 * (as Copy Merged does), or one layer alone (`from`, a step or a layer's
 * group id), kept only inside the area. Null without an area or `from`.
 */
export function copyPlan(photo: PhotoDocument, from?: string): BakePlan | null {
  const area = areaJob(photo);
  return area ? shownOrAlone(photo, from, area) : null;
}

/**
 * What shows (cut by `area`, when there is one), or the layer `from` alone
 * on a clear picture. Null when `from` draws nothing.
 */
function shownOrAlone(
  photo: PhotoDocument,
  from: string | undefined,
  area: AreaJob | null,
): BakePlan | null {
  const cut = area ? { area } : {};
  if (!from) {
    return {
      under: area?.under ?? visibleJobs(photo),
      draw: [],
      clear: false,
      ...cut,
    };
  }
  const draw = aloneJobs(photo, from, { unmixed: true });
  if (!draw.length) return null;
  // Under the step, or under the layer's own step (its first).
  const at = photo.steps.findIndex(
    (each) => each.id === from || inGroup(photo, each, from),
  );
  return {
    under: photo.steps.slice(0, at).map((each) => jobOf(photo, each)),
    draw,
    clear: true,
    ...cut,
  };
}

/**
 * What the worker bakes for Define Pattern: the selection, or the whole
 * picture, as it shows; or one layer alone (`from`) within it. Cut to what
 * is drawn, that is the tile.
 */
export const patternPlan = (photo: PhotoDocument, from?: string) =>
  shownOrAlone(photo, from, areaJob(photo));

/**
 * Where a new layer goes above `id`'s layer: the step it goes after, and
 * the layer it is in (that layer's, when it is in one).
 */
function after(
  photo: PhotoDocument,
  id: string | undefined,
): { at: number; parent?: string } {
  const top = { at: zoneSpans(photo).layer[1] - 1 };
  if (!id) return top;
  const step = photo.steps.find((each) => each.id === id);
  // A layer, or a layer's own step, or a thing on a layer: that layer.
  const layer = photo.groups[id]
    ? id
    : step?.toolId === BOARD_TOOL || boardOf(photo, step)
      ? step?.groupId
      : undefined;
  if (!step && !layer) return top;
  const span = layer ? groupSpan(photo, layer) : null;
  if (!span) return step ? { at: stepIndex(photo, step.id) } : top;
  const parent = parentOf(photo.groups, layer);
  return { at: span.end, ...(parent ? { parent } : {}) };
}

/**
 * Puts the copied selection (`baked` from `copyPlan(photo, from)`) on a new
 * layer of its own: above `from`'s layer, or on top of the layers. One
 * undo; the result is the new Pixels step's id. Of the photo the plan was
 * made of (`copyFlow` guards it).
 */
export function copyArea(
  photo: PhotoDocument,
  { from, baked }: { from?: string; baked: Baked },
): Edit<string> | null {
  const board = getTool(BOARD_TOOL);
  const bitmap = getTool(BITMAP_TOOL);
  if (!board || !bitmap) return null;
  const groupId = crypto.randomUUID();
  const own = toolStep(board, undefined, [], groupId);
  const pixels = toolStep(
    bitmap,
    { asset: baked.assetId, placement: baked.placement },
    [],
    groupId,
  );
  const { at, parent } = after(photo, from);
  const steps = [...photo.steps];
  steps.splice(at + 1, 0, own, pixels);
  return {
    label: 'Copy selection to new layer',
    steps,
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        name: nextLayerName(photo),
        enabled: true,
        board: true,
        ...(parent ? { parent } : {}),
      },
    },
    selection: { kind: 'step', stepId: pixels.id },
    result: pixels.id,
  };
}

/**
 * Makes the pixels `baked` from `patternPlan(photo, from)` a pattern
 * (Photoshop's Define Pattern): the picture of the pattern fill `into`, or
 * of a new pattern fill layer above `from`'s layer (on top of the layers
 * without). One undo; the result is the pattern fill's step id. Null when
 * `into` is no pattern fill. Of the photo the plan was made of
 * (`patternFlow` guards it).
 */
export function definePattern(
  photo: PhotoDocument,
  { from, baked, into }: { from?: string; baked: Baked; into?: string },
): Edit<string> | null {
  const picture = { pattern: 'image', image: baked.assetId };
  if (into) {
    const step = photo.steps.find((each) => each.id === into);
    if (step?.toolId !== PATTERN_TOOL) return null;
    return {
      label: 'Define pattern',
      steps: photo.steps.map((each) =>
        each.id === into
          ? { ...each, values: { ...each.values, ...picture } }
          : each,
      ),
      selection: photo.selection,
      result: into,
    };
  }
  const board = getTool(BOARD_TOOL);
  const fill = getTool(PATTERN_TOOL);
  if (!board || !fill) return null;
  const groupId = crypto.randomUUID();
  const own = toolStep(board, undefined, [], groupId);
  const step = toolStep(fill, picture, [], groupId);
  const { at, parent } = after(photo, from);
  const steps = [...photo.steps];
  steps.splice(at + 1, 0, own, step);
  return {
    label: 'Define pattern',
    steps,
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        name: nextLayerName(photo),
        enabled: true,
        board: true,
        ...(parent ? { parent } : {}),
      },
    },
    selection: { kind: 'step', stepId: step.id },
    result: step.id,
  };
}
