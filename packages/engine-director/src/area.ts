import {
  type Area,
  type AreaDraw,
  type AreaJob,
  type AreaOp,
  type AreaShape,
  type AreaShapeJob,
  isVectorArea,
  MAX_AREA_PARTS,
  normalizeArea,
  normalizeAreaShape,
  type Outline,
  type PathData,
  type PathOp,
  type PathXY,
  pathExtent,
  pathInto,
  type Rect,
  type Size,
  type StepJob,
  shapePath,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { type Baked, type BakePlan, BITMAP_TOOL } from './bake';
import { maskStepOf } from './clip';
import type { PhotoDocument, Step } from './document';
import { type Edit, toolSteps } from './edit';
import { clipJobs, jobOf } from './jobs';
import { addLayer, nextLayerName } from './layers';
import { BOARD_TOOL, groupSpan, outerGroupId, zoneSpans } from './read';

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

const CHANGE_LABELS: Record<AreaChange, string> = {
  replace: 'Select',
  add: 'Add to selection',
  subtract: 'Subtract from selection',
  intersect: 'Intersect with selection',
};

/** An edit of the area alone: the steps stay as they are. Its result is true. */
const areaEdit = (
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
 * Subject and Color looking at the picture as it shows now: up to the top
 * step on it, so layers added later (a fill of the selection) leave it be.
 */
function sampledNow(
  photo: PhotoDocument,
  shape: AreaShape | null,
): AreaShape | null {
  if (shape?.kind !== 'subject' && shape?.kind !== 'color') return shape;
  if (shape.from || shape.upTo) return shape;
  const top = photo.steps[zoneSpans(photo).layer[1] - 1];
  return top ? { ...shape, upTo: top.id } : shape;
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
  const normal = sampledNow(photo, normalizeAreaShape(shape));
  if (!normal) return null;
  const now = photo.area;
  if (!now && change !== 'replace' && change !== 'add') return null;
  let parts: Area['parts'];
  if (!now || change === 'replace') parts = [{ op: 'add', shape: normal }];
  else if (
    now.feather > 0 ||
    now.invert ||
    now.parts.length >= MAX_AREA_PARTS
  ) {
    parts = [
      { op: 'add', shape: { kind: 'area', area: now } },
      { op: change, shape: normal },
    ];
  } else parts = [...now.parts, { op: change, shape: normal }];
  const area = normalizeArea({ parts, feather: 0, invert: false });
  return area ? areaEdit(photo, CHANGE_LABELS[change], area) : null;
}

/** Sets the selection's soft edge, in % of the picture's shorter side (0–50). */
export function featherArea(
  photo: PhotoDocument,
  feather: number,
): Edit<true> | null {
  const now = photo.area;
  if (!now) return null;
  const area = normalizeArea({ ...now, feather });
  if (!area || area.feather === now.feather) return null;
  return { ...areaEdit(photo, 'Feather selection', area), key: 'area:feather' };
}

/** Selects everything but the selection (with none, nothing changes). */
export function invertArea(photo: PhotoDocument): Edit<true> | null {
  const now = photo.area;
  return now
    ? areaEdit(photo, 'Invert selection', { ...now, invert: !now.invert })
    : null;
}

/** Selects nothing. */
export const clearArea = (photo: PhotoDocument): Edit<true> | null =>
  photo.area ? areaEdit(photo, 'Deselect', null) : null;

/* ---------- drawing it ---------- */

function shapeJob(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  shape: AreaShape,
): AreaShapeJob {
  switch (shape.kind) {
    case 'layer':
      return { kind: 'layer', jobs: clipJobs(photo, shape.id) };
    case 'subject':
    case 'color': {
      const { from, upTo, ...rest } = shape;
      if (from) return { ...rest, jobs: clipJobs(photo, from) };
      // The picture as it showed when selected, while layers came since.
      const at = upTo ? photo.steps.findIndex((step) => step.id === upTo) : -1;
      const end = zoneSpans(photo).layer[1];
      return at >= 0 && at < end - 1
        ? {
            ...rest,
            under: photo.steps
              .slice(0, at + 1)
              .map((step) => jobOf(photo, step)),
          }
        : rest;
    }
    case 'area':
      return { kind: 'area', area: drawOf(photo, shape.area) };
    default:
      return shape;
  }
}

const drawOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  area: Area,
): AreaDraw => ({
  parts: area.parts.map(({ op, shape }) => ({
    op,
    shape: shapeJob(photo, shape),
  })),
  feather: area.feather,
  invert: area.invert,
});

/** The steps whose result is the picture the layers draw: what an area sits on. */
const visibleJobs = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) =>
  photo.steps
    .slice(0, zoneSpans(photo).layer[1])
    .map((step) => jobOf(photo, step));

/**
 * The area as the render worker draws it (its `area` request, or a bake's
 * `area`): on the picture as it shows, layers and all, before export
 * settings. Null without an area.
 */
export function areaJob(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  area: Area | undefined = photo.area,
): AreaJob | null {
  return area ? { ...drawOf(photo, area), under: visibleJobs(photo) } : null;
}

/* ---------- as a vector path ---------- */

/** Outlines combined by paper.js (the window loads it; tests use node's). */
export type Combine = (
  op: PathOp,
  outlines: Outline[],
) => PathData | Promise<PathData>;

const mapPath = (path: PathData, map: (point: PathXY) => PathXY): PathData =>
  path.map(({ closed, points }) => ({
    closed,
    points: points.map((point) => ({
      ...map(point),
      ...(point.in ? { in: map(point.in) } : {}),
      ...(point.out ? { out: map(point.out) } : {}),
    })),
  }));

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

/** A mask made from an area: a shape a mask has, a vector path, or pixels. */
export type AreaMask =
  | { kind: 'rect' | 'ellipse'; rect: Rect; feather: number; invert: boolean }
  /** In 0–1 units of the picture, without the area's own inversion. */
  | { kind: 'path'; path: PathData; feather: number; invert: boolean }
  /** The area drawn by the worker (an asset over the whole picture), soft edge and all. */
  | { kind: 'pixels'; assetId: string };

/** The mask an area of one rectangle or ellipse is, needing nothing else. */
export function simpleAreaMask(area: Area): AreaMask | null {
  if (area.parts.length !== 1) return null;
  const [{ op, shape }] = area.parts;
  if (op !== 'add' || (shape.kind !== 'rect' && shape.kind !== 'ellipse')) {
    return null;
  }
  return {
    kind: shape.kind,
    rect: shape.rect,
    feather: area.feather,
    invert: area.invert,
  };
}

/** What using an area needs from whoever holds the photo. */
export type AreaTools = {
  /** paper.js combining (`combinePaths` with the loaded library). */
  combine: Combine;
  /** The picture the layers draw on, in pixels (`PhotoView.frame`). */
  frame: Size;
  /** Draws the area (`areaJob`) and keeps it as an asset; null when it is empty. */
  maskAsset(job: AreaJob): Promise<string | null>;
};

/**
 * The selection as a mask: one rectangle or ellipse as itself, outlines as
 * a vector path, anything else as pixels the worker draws. Null when
 * nothing is selected, or nothing is left of it.
 */
export async function areaMaskFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  tools: AreaTools,
): Promise<AreaMask | null> {
  const { area } = photo;
  if (!area) return null;
  const simple = simpleAreaMask(area);
  if (simple) return simple;
  const path = await areaPath(area, tools.frame, tools.combine);
  if (path) {
    return path.length
      ? { kind: 'path', path, feather: area.feather, invert: area.invert }
      : area.invert
        ? { kind: 'rect', rect: FULL, feather: 0, invert: false }
        : null;
  }
  const job = areaJob(photo, area);
  const assetId = job ? await tools.maskAsset(job) : null;
  return assetId ? { kind: 'pixels', assetId } : null;
}

const FULL = { x: 0, y: 0, width: 1, height: 1 };

/**
 * What fills the selection: a vector path when it is hard-edged outlines,
 * else pixels the worker draws. Null when nothing is selected or left.
 */
export async function areaFillFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  tools: AreaTools,
): Promise<AreaFill | null> {
  const { area } = photo;
  if (!area) return null;
  if (area.feather === 0) {
    const path = await areaPath(area, tools.frame, tools.combine, {
      inverted: true,
    });
    if (path) return path.length ? { kind: 'path', path } : null;
  }
  const job = areaJob(photo, area);
  const assetId = job ? await tools.maskAsset(job) : null;
  return assetId ? { kind: 'pixels', assetId } : null;
}

function maskValues(mask: AreaMask) {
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
    case 'pixels':
      return {
        mask: 'pixels',
        maskImage: mask.assetId,
        maskFeather: 0,
        maskInvert: false,
      };
  }
}

/**
 * Gives layers `ids` (manual layers, or layers by group id) the selection
 * as their mask, in place of the one they had. One undo; the result is the
 * ids of the steps masked. Null when none can hold a mask.
 */
export function maskWithArea(
  photo: PhotoDocument,
  { ids, mask }: { ids: string[]; mask: AreaMask },
): Edit<string[]> | null {
  const targets = new Set(ids.flatMap((id) => maskStepOf(photo, id)?.id ?? []));
  if (!targets.size) return null;
  const values = maskValues(mask);
  return {
    label: 'Mask from selection',
    steps: photo.steps.map((step) =>
      targets.has(step.id)
        ? { ...step, values: { ...step.values, ...values } }
        : step,
    ),
    selection: photo.selection,
    result: [...targets],
  };
}

/** What fills an area: a vector path (inversion folded in), or a mask asset. */
export type AreaFill =
  | { kind: 'path'; path: PathData }
  | { kind: 'pixels'; assetId: string };

/** The smallest side of a path's box, so a flat one still has one. */
const THIN = 0.002;

/**
 * Fills the selection with `color` on a new layer on top: a filled path
 * when the area is outlines (Illustrator's side: its points stay editable),
 * else a color fill masked by the area's pixels. One undo; the result is
 * the new step's id. Null when there is nothing to fill.
 */
export function fillArea(
  photo: PhotoDocument,
  { color, fill }: { color: string; fill: AreaFill },
  others: string[] = [],
): Edit<string> | null {
  const top: PhotoDocument = { ...photo, selection: { kind: 'output' } };
  const name = nextLayerName(photo);
  let made: Edit<string> | null;
  if (fill.kind === 'path') {
    const drawn = fill.path.filter((subpath) => subpath.points.length > 1);
    if (!drawn.length) return null;
    const extent = pathExtent(drawn);
    const rect = {
      x: extent.x,
      y: extent.y,
      width: Math.max(extent.width, THIN),
      height: Math.max(extent.height, THIN),
    };
    made = addLayer(
      top,
      {
        toolId: 'layer:path',
        values: {
          path: pathInto(drawn, rect),
          placement: { ...rect, rotation: 0 },
          fillStyle: 'solid',
          fill: color,
          strokeWidth: 0,
          fillRule: 'nonzero',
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
        values: {
          color,
          ...maskValues({ kind: 'pixels', assetId: fill.assetId }),
        },
        name,
      },
      others,
    );
  }
  return made && { ...made, label: 'Fill selection' };
}

/** A job drawn on its own, not as part of a board. */
const loose = ({ board: _board, boardFrom: _from, ...job }: StepJob) => job;

/** A manual layer drawn as it is, at full strength, without its mask. */
const unmixed = (step: Step): Step => ({
  ...step,
  enabled: true,
  values: step.toolId.startsWith('layer:')
    ? { ...step.values, opacity: 100, blend: 'source-over', mask: 'none' }
    : step.values,
});

const indexOf = (photo: PhotoDocument, id: string) =>
  photo.steps.findIndex((step) => step.id === id);

const samePlan = (a: BakePlan | null, b: BakePlan) =>
  !!a && stableStringify(a) === stableStringify(b);

/**
 * What the worker bakes to delete the selection from a Pixels layer: its
 * pixels alone, keeping only what is outside the area. Null without an
 * area, or when `stepId` is not a Pixels layer (rasterize it first).
 */
export function erasePlan(
  photo: PhotoDocument,
  stepId: string,
): BakePlan | null {
  const at = indexOf(photo, stepId);
  const step = photo.steps[at];
  if (!photo.area || step?.toolId !== BITMAP_TOOL) return null;
  const outside = { ...photo.area, invert: !photo.area.invert };
  return {
    under: photo.steps.slice(0, at).map((each) => jobOf(photo, each)),
    draw: [loose(jobOf(photo, unmixed(step)))],
    clear: true,
    area: areaJob(photo, outside) ?? undefined,
  };
}

/**
 * Deletes the selection from a Pixels layer: its pixels become what the
 * worker baked from `plan` (`baked`), moved and mixed as they were; with
 * nothing left (`baked` null) the layer's pixels go. One undo; the result
 * is the Pixels step's id, or null when it went. Null (no edit) when the
 * photo changed since the plan was made.
 */
export function eraseInArea(
  photo: PhotoDocument,
  {
    stepId,
    plan,
    baked,
  }: { stepId: string; plan: BakePlan; baked: Baked | null },
): Edit<string | null> | null {
  if (!samePlan(erasePlan(photo, stepId), plan)) return null;
  if (baked && !samePlan(baked.plan, plan)) return null;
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

/** The steps a layer is drawn from alone: a step, or a layer's contents. */
function drawnAlone(
  photo: PhotoDocument,
  id: string,
): { steps: Step[]; jobs: StepJob[] } | null {
  const step = photo.steps.find((each) => each.id === id);
  const groupId =
    step?.toolId === BOARD_TOOL ? step.groupId : step ? undefined : id;
  const group = groupId ? photo.groups[groupId] : undefined;
  if (group?.board) {
    const groups = { ...photo.groups, [group.id]: { ...group, enabled: true } };
    const steps = photo.steps.filter((each) => each.groupId === group.id);
    const contents = steps.filter((each) => each.toolId !== BOARD_TOOL);
    return {
      steps,
      jobs: contents.map((each) =>
        loose(jobOf({ steps: photo.steps, groups }, each)),
      ),
    };
  }
  if (!step) return null;
  return { steps: [step], jobs: [loose(jobOf(photo, unmixed(step)))] };
}

/**
 * What the worker bakes to copy the selection to a new layer: what shows
 * (as Copy Merged does), or one layer alone (`from`, a step or a layer's
 * group id), kept only inside the area. Null without an area or `from`.
 */
export function copyPlan(photo: PhotoDocument, from?: string): BakePlan | null {
  const area = areaJob(photo);
  if (!area) return null;
  if (!from) return { under: area.under, draw: [], clear: false, area };
  const alone = drawnAlone(photo, from);
  if (!alone?.jobs.length) return null;
  const at = indexOf(photo, alone.steps[0].id);
  return {
    under: photo.steps.slice(0, at).map((each) => jobOf(photo, each)),
    draw: alone.jobs,
    clear: true,
    area,
  };
}

/** Where a new layer goes above `id`'s layer: after it, outside any recipe. */
function after(photo: PhotoDocument, id: string | undefined): number {
  if (!id) return zoneSpans(photo).layer[1] - 1;
  const step =
    photo.steps.find((each) => each.id === id) ??
    photo.steps.find((each) => each.groupId === id);
  if (!step) return zoneSpans(photo).layer[1] - 1;
  const outer = outerGroupId(photo.groups, step);
  const span = outer ? groupSpan(photo, outer) : null;
  return span ? span.end : indexOf(photo, step.id);
}

/**
 * Puts the copied selection (`baked` from `copyPlan(photo, from)`) on a new
 * layer of its own: above `from`'s layer, or on top of the layers. One
 * undo; the result is the new Pixels step's id. Null when the photo changed
 * since the plan was made.
 */
export function copyArea(
  photo: PhotoDocument,
  { from, baked }: { from?: string; baked: Baked },
): Edit<string> | null {
  if (!samePlan(copyPlan(photo, from), baked.plan)) return null;
  const board = getTool(BOARD_TOOL);
  const bitmap = getTool(BITMAP_TOOL);
  if (!board || !bitmap) return null;
  const groupId = crypto.randomUUID();
  const own = toolSteps(board, undefined, undefined, [], groupId);
  const [pixels] = toolSteps(
    bitmap,
    { asset: baked.assetId, placement: baked.placement },
    undefined,
    [],
    groupId,
  );
  const at = after(photo, from);
  const steps = [...photo.steps];
  steps.splice(at + 1, 0, ...own, pixels);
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
      },
    },
    selection: { kind: 'step', stepId: pixels.id },
    result: pixels.id,
  };
}
