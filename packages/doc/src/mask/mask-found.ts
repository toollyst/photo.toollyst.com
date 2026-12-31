import {
  type AnswerJob,
  type Area,
  type AreaAsk,
  type AreaJob,
  type AreaModify,
  type AreaPart,
  type AreaShape,
  areaAssets,
  changeLooks,
  isAreaKept,
  isFindable,
  isOfPhoto,
  normalizeAreaShape,
  type Sampled,
  stableStringify,
  strokesLook,
} from '@photo/engine';

import {
  type AreaChange,
  type AreaMask,
  answerJob,
  areaJob,
  areaLooks,
  areaMaskFor,
  areaReads,
  simpleAreaMask,
} from '../area/area';
import { areaBox } from '../area/area-box';
import { drawnArea, drawnAs, isDrawn } from '../area/area-drawn';
import { covers, extended } from '../area/area-kept';
import { askedShape } from '../area/found-shape';
import { foundIn } from '../area/pick';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts, Prepared } from '../flows';
import { isPicture, isThing, takesFringe } from '../layers/draws';
import { stepLayers } from '../step-layers';
import { maskStepOf } from './clip';
import {
  changeMask,
  type MaskStart,
  maskHost,
  openedMask,
  selectMask,
} from './mask-host';
import {
  contentOf,
  emptied,
  keepsMask,
  type MaskNow,
  type MaskRow,
  maskArea,
  maskEdit,
  maskNow,
  maskRows,
  refinedArea,
  rowAt,
  withDrawn,
  withPart,
  withRefined,
  withRow,
} from './mask-parts';

/*
 * What is found in the picture for a mask is found once and kept as pixels,
 * with what was looked for beside them: a slider under the layer doesn't
 * have a model look again, a work opened again shows what it showed, and it
 * is looked for again only when that is asked. One way to it, whether a
 * selection is made a mask, a part is added to one, or an agent does
 * either; an edge refined on it is kept as the pixels it came to the same.
 *
 * What a mask's parts look at is what shows under its layer (`below`), all
 * of the photo there though the layer is on one of its own, or what the
 * layer draws itself (`from` its step).
 */

/** A document whose mask of a layer is looked at as its selection is: on what is under that layer. */
export type UnderMask = PhotoDocument & { below: string };

export const underMask = (photo: PhotoDocument, stepId: string): UnderMask => {
  // What the selection came to is of what that looked at.
  const { area: _, drawn: __, ...rest } = photo;
  return { ...rest, below: stepId };
};

type Looked = Pick<PhotoDocument, 'steps' | 'groups'> & { below?: string };
type Drawing = Pick<PhotoPorts, 'maskAsset'>;

const alone = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** A question asked of what a layer draws (`from`), or, without it, of the picture it is on. */
function askedFrom(shape: AreaShape, from?: string): AreaShape {
  if (shape.kind === 'area') {
    return {
      ...shape,
      area: {
        ...shape.area,
        parts: shape.area.parts.map((part) => ({
          ...part,
          shape: askedFrom(part.shape, from),
        })),
      },
    };
  }
  return from ? ({ ...shape, from } as AreaShape) : shape;
}

/** Whether a question is of all but what it names: with nothing of that there, it is everything. */
const isOutside = (shape: AreaShape) => shape.kind === 'area';

/** An area drawn as kept pixels; null when nothing is in it. */
async function pixelsOf(
  photo: Looked,
  area: Area,
  { maskAsset }: Drawing,
): Promise<Extract<AreaShape, { kind: 'pixels' }> | null> {
  const job = areaJob(photo, area);
  const made = job && (await maskAsset(job));
  return (
    made && {
      kind: 'pixels',
      asset: made.assetId,
      ...(made.bounds ? { bounds: made.bounds } : {}),
    }
  );
}

/**
 * What a shape finds in the picture, as pixels with what was looked for
 * (`asked`, the shape when left out); null when nothing of it is there.
 */
async function bakedShape(
  photo: Looked,
  shape: AreaShape,
  ports: Drawing,
  asked: AreaShape | null = askedShape(shape),
): Promise<Extract<AreaShape, { kind: 'pixels' }> | null> {
  const pixels = await pixelsOf(photo, alone(shape), ports);
  return pixels && asked ? { ...pixels, found: asked } : pixels;
}

/* ---------- a selection made a mask ---------- */

/** A selection as a mask keeps it: its parts, and the assets made for them. */
type Kept = { area: Area; assets: string[] };

/** A change of a selection as a mask has it: it looks at what its layer is on, or at what it draws. */
const keptChange = (change: AreaModify): AreaModify => {
  const {
    from: _,
    upTo: __,
    without: ___,
    ...rest
  } = change as AreaModify & Sampled;
  return rest as AreaModify;
};

/**
 * What is selected as a mask keeps it: shapes as they are, what was found
 * in the picture as pixels with what was looked for, each part its own, and
 * its edge's values with the pixels it comes to. All of it is drawn at once.
 * Null when nothing is in it.
 */
async function keptArea(
  photo: Looked,
  area: Area,
  ports: Drawing,
): Promise<Kept | null> {
  const as = drawnArea(area);
  if (!as) return null;
  if (isAreaKept(as)) {
    const { decontaminate: _, ...shapes } = as;
    return { area: shapes, assets: [] };
  }
  const changes = as.modify?.map(keptChange);
  const [parts, drawn] = await Promise.all([
    Promise.all(as.parts.map((part) => keptPart(photo, part, ports))),
    as.modify?.some(changeLooks)
      ? pixelsOf(photo, { ...as, invert: false }, ports)
      : null,
  ]);
  const assets = [
    ...parts.flatMap((part) => part?.assets ?? []),
    ...(drawn ? [drawn.asset] : []),
  ];
  const there = parts.flatMap((part, index): AreaPart[] => {
    if (part) return [{ op: as.parts[index].op, shape: part.shape }];
    // Nothing to add or take away; intersected with, it leaves nothing.
    return as.parts[index].op === 'intersect'
      ? [{ op: 'intersect', shape: NOWHERE }]
      : [];
  });
  if (!there.length) return null;
  const { level, invert } = contentOf(
    {
      parts: there,
      feather: as.feather,
      invert: as.invert,
      ...(changes ? { modify: changes } : {}),
    },
    drawn,
  );
  return { area: { ...level, feather: 0, invert }, assets };
}

/** A shape with nothing of the picture in it. */
const NOWHERE: AreaShape = {
  kind: 'rect',
  rect: { x: -2, y: -2, width: 0.5, height: 0.5 },
};

/** One shape of a selection as a mask keeps it; null when nothing is there. */
async function keptPart(
  photo: Looked,
  { shape }: AreaPart,
  ports: Drawing,
): Promise<{ shape: AreaShape; assets: string[] } | null> {
  if (isAreaKept(alone(shape))) return { shape, assets: [] };
  if (shape.kind === 'area' && !isFindable(shape)) {
    const kept = await keptArea(photo, shape.area, ports);
    return kept && { shape: shapeOf(kept.area), assets: kept.assets };
  }
  const pixels = isFindable(shape)
    ? await bakedShape(photo, shape, ports)
    : await pixelsOf(photo, alone(shape), ports);
  return pixels && { shape: pixels, assets: [pixels.asset] };
}

/** An area as one shape: its only one, where nothing else was done. */
export function shapeOf(area: Area): AreaShape {
  const [part, ...more] = area.parts;
  return !more.length &&
    part?.op === 'add' &&
    !area.shown &&
    !area.feather &&
    !area.invert &&
    !area.modify?.length
    ? part.shape
    : { kind: 'area', area };
}

/** What is selected as a mask keeps it (`keptArea`); null when nothing is selected, or on the picture. */
export async function keptSelection(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  ports: Pick<PhotoPorts, 'maskAsset' | 'frame'>,
): Promise<Kept | null> {
  const { area } = photo;
  if (!area || areaBox(area, ports.frame) === null) return null;
  return keptArea(photo, area, ports);
}

/**
 * The selection as the mask a layer gets of it: a rectangle, an ellipse, a
 * path or strokes as themselves, anything else as its parts (`keptArea`).
 */
export async function foundMaskFor(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'area'>,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<AreaMask | null> {
  const { area } = photo;
  if (!area) return null;
  const outlines = area.parts.every(({ shape }) => isAreaKept(alone(shape)));
  if (simpleAreaMask(area) || (outlines && isAreaKept(area))) {
    return areaMaskFor(photo, ports);
  }
  const kept = await keptSelection(photo, ports);
  return kept && { kind: 'area', area: kept.area };
}

/** A mask's area as one a layer that is a picture has: what was found is looked for in what it draws, when it is again. */
export function maskOnLayer(
  photo: PhotoDocument,
  step: Step,
  area: Area,
): Area {
  if (!isPicture(photo, step)) return area;
  const shape = (each: AreaShape): AreaShape => {
    switch (each.kind) {
      case 'pixels':
        return each.found
          ? { ...each, found: askedFrom(each.found, step.id) }
          : each;
      case 'area':
        return drawnAs(each, inside(each.area), (drawn) => drawn);
      case 'moved':
        return { ...each, area: inside(each.area) };
      default:
        return each;
    }
  };
  const inside = (each: Area): Area => ({
    ...each,
    parts: each.parts.map((part) => ({ ...part, shape: shape(part.shape) })),
    ...(each.modify
      ? {
          modify: each.modify.map((change) =>
            changeLooks(change)
              ? ({ ...change, from: step.id } as AreaModify)
              : change,
          ),
        }
      : {}),
  });
  return inside(area);
}

/** An ask of the picture a layer's mask looks at: what shows under it, or what it draws (`lookIn`). */
export const askMask = (
  photo: PhotoDocument,
  id: string,
  ask: AreaAsk,
  lookIn: LookIn,
): AnswerJob => {
  const stepId = openMask(photo, id)?.stepId ?? id;
  return answerJob(
    underMask(photo, stepId),
    ask,
    lookIn === 'layer' ? { from: stepId } : {},
  );
};

/* ---------- parts found for a mask ---------- */

/** What a part of a mask is looked for in: what the layer draws, or what shows under it. */
export type LookIn = 'layer' | 'under';

/** What a new part is looked for in when nothing is said: a picture's own, and what is under anything else. */
export const looksIn = (photo: PhotoDocument, step: Step): LookIn =>
  isPicture(photo, step) ? 'layer' : 'under';

/** The mask of a layer, when it is one its parts can be changed; null for none. */
function openMask(photo: PhotoDocument, id: string): MaskNow | null {
  const mask = maskNow(photo, id);
  return mask && mask !== 'brightness' ? mask : null;
}

const stepIn = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

/** What finding a shape for a step's mask reads of the document. */
const readsOf = (stepId: string, shape: AreaShape) => (now: PhotoDocument) =>
  areaLooks(underMask(now, stepId), alone(shape)).at;

/** What a shape finds for a layer's mask: pixels, with what was looked for and what it is of. */
export async function findForMask(
  photo: PhotoDocument,
  stepId: string,
  shape: AreaShape,
  lookIn: LookIn,
  ports: Pick<PhotoPorts, 'maskAsset' | 'answer'>,
): Promise<{ shape: AreaShape; asked: AreaShape; assets: string[] } | null> {
  const step = stepIn(photo, stepId);
  const bare = step && askedShape(shape);
  if (!bare) return null;
  const doc = underMask(photo, stepId);
  const from = lookIn === 'layer' ? step.id : undefined;
  const wanted = askedFrom(bare, from);
  const seen = await foundIn(doc, wanted, ports);
  if (!seen) return null;
  if (isOutside(seen.shape) && seen.shape.kind === 'area') {
    // All but a thing that isn't there is no find.
    const [inner] = seen.shape.area.parts;
    if (!(await pixelsOf(doc, alone(inner.shape), ports))) return null;
  }
  const pixels = await bakedShape(doc, seen.shape, ports, seen.shape);
  if (!pixels) return null;
  // Of the photo under a thing, it stays there as the thing moves.
  const stays = lookIn === 'under' && isThing(photo, step);
  return {
    shape: stays ? { ...pixels, stays: true } : pixels,
    asked: seen.shape,
    assets: [pixels.asset],
  };
}

/* ---------- a cutout its model made ---------- */

/** A cutout that keeps what its model finds, as a mask is changed: its own step; null for any other layer. */
function modelCutout(photo: PhotoDocument, id: string): Step | null {
  const mask = openMask(photo, id);
  return mask?.is === 'model' ? (stepIn(photo, mask.stepId) ?? null) : null;
}

const propsOf = (step: Step): Record<string, unknown> =>
  stepLayers(step)?.[0]?.props ?? {};

/** What a model's cutout cuts by, to draw: the subject, its edge by the cutout's own values. */
function cutJob(photo: PhotoDocument, step: Step): AreaJob | null {
  const job = areaJob(underMask(photo, step.id), alone({ kind: 'subject' }));
  const { refine, edge } = propsOf(step);
  const cut = {
    step: step.id,
    refine: Number(refine) || 0,
    edge: Number(edge),
  };
  return (
    job && {
      ...job,
      parts: job.parts.map((part) =>
        part.shape.kind === 'subject'
          ? { ...part, shape: { ...part.shape, cut } }
          : part,
      ),
    }
  );
}

/** What a layer's mask is drawn of, for a small picture of it, and the step it is on; null for one that has none, or one by how light another layer is. */
export function maskJob(
  photo: PhotoDocument,
  id: string,
): { job: AreaJob; stepId: string } | null {
  const cut = modelCutout(photo, id);
  const doc = cut ? null : maskDoc(photo, id);
  const job = cut ? cutJob(photo, cut) : doc && areaJob(doc);
  const stepId = cut?.id ?? doc?.below;
  return job && stepId ? { job, stepId } : null;
}

/** What a model's cutout cuts by, by name: the picture it is on and its own edge. Null for one that isn't such. */
export function cutoutName(photo: PhotoDocument, id: string): string | null {
  const step = modelCutout(photo, id);
  if (!step) return null;
  const { refine, edge } = propsOf(step);
  return stableStringify([
    refine,
    edge,
    areaLooks(underMask(photo, step.id), alone({ kind: 'subject' })).at,
  ]);
}

/**
 * What a model's cutout cuts by now, kept as pixels: what its mask starts
 * from as it is changed, so nothing but the change shows. The color taken
 * from along its edge goes on being. Null for any other layer.
 */
export async function cutoutStart(
  photo: PhotoDocument,
  id: string,
  { maskAsset }: Drawing,
): Promise<MaskStart | null> {
  const step = modelCutout(photo, id);
  const job = step && cutJob(photo, step);
  const made = job && (await maskAsset(job));
  if (!made) return null;
  const { defringe } = propsOf(step);
  return {
    shape: {
      kind: 'pixels',
      asset: made.assetId,
      ...(made.bounds ? { bounds: made.bounds } : {}),
      found: { kind: 'subject' },
    },
    more: Number(defringe) > 0 ? { fringe: 100 } : {},
  };
}

/** Whether a shape of a layer is of another there is than the masked `step`: any other can't be drawn. */
export const isOfAnother = (
  photo: PhotoDocument,
  step: Step,
  { id }: { id: string },
): boolean =>
  maskStepOf(photo, id)?.id !== step.id &&
  (photo.steps.some((each) => each.id === id) || !!photo.groups[id]?.board);

/**
 * A part found and put at the end of a layer's mask, combined as `op`
 * shows; `empty` when nothing of it is there. The result is whose mask it
 * is on (`changeMask`).
 */
export async function maskPartFlow(
  photo: PhotoDocument,
  {
    id,
    op,
    shape,
    lookIn,
  }: { id: string; op: AreaChange; shape: AreaShape; lookIn?: LookIn },
  ports: Pick<PhotoPorts, 'maskAsset' | 'answer'>,
): Promise<Flow<string>> {
  // A blur is looked at where it is: under the layer it goes on is what is under it.
  const step =
    stepIn(photo, id) ?? stepIn(photo, openMask(photo, id)?.stepId ?? '');
  if (
    !step ||
    !maskHost(photo, id) ||
    (shape.kind === 'layer' && !isOfAnother(photo, step, shape))
  ) {
    return { problem: 'nothing' };
  }
  const [made, start] = await Promise.all([
    isFindable(shape)
      ? findForMask(
          photo,
          step.id,
          shape,
          lookIn ?? looksIn(photo, step),
          ports,
        )
      : { shape, asked: shape, assets: [] },
    cutoutStart(photo, id, ports),
  ]);
  if (!made) return { problem: 'empty' };
  return guarded(
    photo,
    { also: (now) => [readsOf(step.id, made.asked)(now), cutoutName(now, id)] },
    (now) =>
      changeMask(
        now,
        id,
        (mask) =>
          op === 'replace'
            ? withPart(emptied(mask), 'add', made.shape)
            : withPart(mask, op, made.shape),
        PART_LABELS[op],
        { start },
      ),
    [...made.assets, ...startAssets(start)],
  );
}

/** The pixels made for what a mask starts from. */
const startAssets = (start: MaskStart | null): string[] =>
  start?.shape.kind === 'pixels' ? [start.shape.asset] : [];

/** `changeMask` for a call that can wait: a model's cutout is drawn first, to go on from what it cuts by. */
export async function changeMaskFlow(
  photo: PhotoDocument,
  id: string,
  change: (mask: MaskNow) => MaskNow | null,
  label: string,
  ports: Pick<PhotoPorts, 'maskAsset'>,
): Promise<Flow<string>> {
  const start = await cutoutStart(photo, id, ports);
  return guarded(
    photo,
    { also: (now) => cutoutName(now, id) },
    (now) => changeMask(now, id, change, label, { start }),
    startAssets(start),
  );
}

/** What a layer's mask shows as the selection (`selectMask`), a model's cutout drawn first. */
export async function selectMaskFlow(
  photo: PhotoDocument,
  id: string,
  ports: Pick<PhotoPorts, 'maskAsset'>,
): Promise<Flow<true>> {
  const start = await cutoutStart(photo, id, ports);
  const mask = openedMask(photo, id, start)?.mask;
  const area = mask && maskArea(mask);
  // Strokes held to like colors look at what the layer is on: selected, they
  // would look at all that shows.
  const looks = !!area && strokesLook(area);
  const drawn = looks
    ? await pixelsOf(underMask(photo, mask.stepId), area, ports)
    : null;
  if (looks && !drawn) return { problem: 'empty' };
  return guarded(
    photo,
    {
      also: (now) => [
        cutoutName(now, id),
        looks &&
          areaLooks(underMask(now, mask.stepId), alone({ kind: 'subject' })).at,
      ],
    },
    (now) => selectMask(now, id, start, drawn),
    [...startAssets(start), drawn?.asset],
  );
}

/**
 * What is selected put in a layer's mask as one part, as a mask keeps it
 * (`keptSelection`). `empty` when nothing is selected, or on the picture.
 */
export async function selectionPartFlow(
  photo: PhotoDocument,
  { id, op }: { id: string; op: AreaChange },
  ports: Pick<PhotoPorts, 'maskAsset' | 'answer' | 'frame'>,
): Promise<Flow<string>> {
  const kept = await keptSelection(photo, ports);
  if (!kept) return { problem: 'empty' };
  const flow = await maskPartFlow(
    photo,
    { id, op, shape: shapeOf(kept.area) },
    ports,
  );
  if ('problem' in flow) return flow;
  return guarded(
    photo,
    { also: areaReads },
    (now, others) => flow.make(now, others),
    [...flow.assets, ...kept.assets],
  );
}

export const PART_LABELS: Record<AreaChange, string> = {
  replace: 'Mask',
  add: 'Add to mask',
  subtract: 'Subtract from mask',
  intersect: 'Intersect mask',
};

/** What a row's pixels were looked for by, wherever they went since; the shape itself for one drawn anew each time. Null when nothing was. */
export function askedOfRow({
  shape,
}: Pick<MaskRow, 'shape'>): AreaShape | null {
  const [part, ...more] = shape.kind === 'moved' ? shape.area.parts : [];
  const kept = part && !more.length ? part.shape : shape;
  if (kept.kind === 'pixels') return kept.found ?? null;
  return isFindable(kept) ? kept : null;
}

/** What a question looks at: `from` a layer, what that draws. */
function lookOf(shape: AreaShape): LookIn {
  const asked =
    shape.kind === 'area' ? (shape.area.parts[0]?.shape ?? shape) : shape;
  return (asked as Sampled).from ? 'layer' : 'under';
}

/** A question with other values, whether it is of a thing or of all but it. */
export function askedWith(
  shape: AreaShape,
  values: Record<string, unknown>,
): AreaShape | null {
  if (shape.kind !== 'area') return normalizeAreaShape({ ...shape, ...values });
  const [part] = shape.area.parts;
  const inner = part && askedWith(part.shape, values);
  return (
    inner && {
      ...shape,
      area: { ...shape.area, parts: [{ op: 'add', shape: inner }] },
    }
  );
}

/**
 * A row looked for again in the picture as it is now, or with other values
 * (`values`: a tolerance, how far, which parts of a person): it alone is
 * found anew. `empty` when nothing is there, the row as it was.
 */
export async function refindFlow(
  photo: PhotoDocument,
  {
    id,
    row,
    values,
  }: {
    id: string;
    row: Pick<MaskRow, 'path' | 'role'>;
    values?: Record<string, unknown>;
  },
  ports: Pick<PhotoPorts, 'maskAsset' | 'answer'>,
): Promise<Flow<string>> {
  const mask = openMask(photo, id);
  const now = mask && rowAt(mask, row);
  const asked = now && askedOfRow(now);
  const next = asked && askedWith(asked, values ?? {});
  if (!mask || !next) return { problem: 'nothing' };
  const made = await findForMask(photo, mask.stepId, next, lookOf(next), ports);
  if (!made) return { problem: 'empty' };
  return guarded(
    photo,
    {
      also: (now) => [
        readsOf(mask.stepId, made.asked)(now),
        // The row it is: gone or another by then, there is nothing to put it in.
        askedAt(now, id, row),
      ],
    },
    (now) => {
      const then = openMask(now, id);
      const changed = then && withRow(then, row, { shape: made.shape });
      return (
        changed &&
        maskEdit(now, changed, values ? 'Change mask' : 'Find mask again')
      );
    },
    made.assets,
  );
}

const askedAt = (
  photo: PhotoDocument,
  id: string,
  row: Pick<MaskRow, 'path' | 'role'>,
) => {
  const mask = openMask(photo, id);
  const now = mask && rowAt(mask, row);
  return now ? askedOfRow(now) : null;
};

/* ---------- an edge refined ---------- */

/** The row of an edge whose pixels aren't kept as it is now: what it is refined on is all kept, and it looks at the picture. */
function looseEdge(mask: MaskNow): MaskRow | undefined {
  return maskRows(mask).find(({ role, shape, off }) => {
    if (role !== 'edge' || off || shape.kind !== 'area') return false;
    if (isDrawn(shape)) return false;
    const { modify = [], ...first } = shape.area;
    const kept = drawnArea(first);
    return modify.some(changeLooks) && !!kept && isAreaKept(kept);
  });
}

/** Whether a layer's mask has an edge to be drawn and kept (`keepEdgesFlow`). */
export const hasLooseEdge = (photo: PhotoDocument, id: string): boolean => {
  const mask = openMask(photo, id);
  return !!mask && !!looseEdge(mask);
};

/**
 * The edges of a layer's mask drawn as they are now, and kept with it, so
 * what changes under the layer doesn't have them found again. `empty` when
 * nothing is left inside one: it goes on being drawn from its values.
 */
export async function keepEdgesFlow(
  photo: PhotoDocument,
  id: string,
  ports: Drawing,
): Promise<Flow<string>> {
  const mask = openMask(photo, id);
  const row = mask && looseEdge(mask);
  if (!mask || row?.shape.kind !== 'area') return { problem: 'nothing' };
  const { area } = row.shape;
  const doc = underMask(photo, mask.stepId);
  const pixels = await pixelsOf(doc, area, ports);
  if (!pixels) return { problem: 'empty' };
  return guarded(
    photo,
    { also: (now) => looseArea(now, id) },
    (now) => {
      const then = openMask(now, id);
      const changed = then && withEdge(then, row, withDrawn(area, pixels));
      return changed && maskEdit(now, changed, 'Refine mask edge');
    },
    [pixels.asset],
  );
}

const looseArea = (photo: PhotoDocument, id: string) => {
  const mask = openMask(photo, id);
  return (mask && looseEdge(mask)?.shape) ?? null;
};

/* ---------- a mask on a photo that shows more ---------- */

/** What a row was found as, when the picture there is now reaches past it: a crop let out since. */
function shortOf(row: MaskRow): AreaShape | null {
  const { role, shape } = row;
  if (role === 'edge') {
    return shape.kind === 'area' &&
      shape.drawn &&
      isDrawn(shape) &&
      !covers(shape.drawn.shape)
      ? shape.drawn.shape
      : null;
  }
  return !covers(shape) && askedOfRow(row) ? shape : null;
}

/** Whether what was found for a layer's mask is not of all there is of the picture now. */
export const isMaskShort = (photo: PhotoDocument, id: string): boolean => {
  const mask = openMask(photo, id);
  return !!mask && maskRows(mask).some(shortOf);
};

/** The questions such a mask is found by. */
export const askedOfShort = (photo: PhotoDocument, id: string): AreaShape[] => {
  const mask = openMask(photo, id);
  return mask
    ? maskRows(mask).flatMap((row) =>
        shortOf(row) ? (askedOfRow(row) ?? []) : [],
      )
    : [];
};

/**
 * What was found for a layer's mask, found on what of the picture came to
 * light since as well, there alone: where it was, it is what it was.
 */
export async function coverMaskFlow(
  photo: PhotoDocument,
  id: string,
  ports: Drawing,
): Promise<Flow<string>> {
  const mask = openMask(photo, id);
  if (!mask) return { problem: 'nothing' };
  const doc = underMask(photo, mask.stepId);
  const assets: string[] = [];
  let next: MaskNow = mask;
  for (const row of maskRows(mask)) {
    const was = shortOf(row);
    const now = was && rowAt(next, row);
    if (!was || !now) continue;
    const asked = row.role === 'edge' ? null : askedOfRow(row);
    // An edge on parts that were just found further, themselves.
    const live = now.shape.kind === 'area' ? now.shape.area : null;
    const area = asked ? alone(asked) : live;
    const pixels = area && (await pixelsOf(doc, extended(area, was), ports));
    if (!area || !pixels) continue;
    assets.push(pixels.asset);
    next =
      withRow(next, row, {
        shape: asked
          ? {
              ...pixels,
              found: asked,
              ...(isOfPhoto(row.shape) ? { stays: true as const } : {}),
            }
          : withDrawn(area, pixels),
      }) ?? next;
  }
  if (next === mask) return { problem: 'nothing' };
  return guarded(
    photo,
    {
      also: (now) => {
        const then = openMask(now, id);
        return [
          then && maskArea(then),
          readsOf(mask.stepId, { kind: 'sky' })(now),
        ];
      },
    },
    (now) => maskEdit(now, next, 'Find mask again'),
    assets,
  );
}

/** A mask with an edge's row as another shape. */
const withEdge = (mask: MaskNow, row: MaskRow, shape: AreaShape) =>
  withRow(mask, row, { shape });

/* ---------- a mask worked on as a selection ---------- */

/** A document whose selection is a layer's mask, on what is under that layer: what shows it and what is told of it. Null for one that has none. */
export function maskDoc(photo: PhotoDocument, id: string): UnderMask | null {
  const mask = openMask(photo, id);
  const area = mask && maskArea(mask);
  return area ? { ...underMask(photo, mask.stepId), area } : null;
}

/** The value a layer keeps the color its mask's edge loses in; null for one that has no use of it. */
const fringeOf = (photo: PhotoDocument, step: Step): string | null =>
  !takesFringe(photo, step)
    ? null
    : keepsMask(step)
      ? 'fringe'
      : 'maskDecontaminate';

/** The same with what the mask's edge is refined on (`refinedArea`): what a hand on a selection's edge works on. */
export function refineDoc(
  photo: PhotoDocument,
  id: string,
  picked?: Pick<MaskRow, 'path' | 'role'> | null,
): UnderMask | null {
  const mask = openMask(photo, id);
  const step = mask && stepIn(photo, mask.stepId);
  const area = mask && refinedArea(mask, picked);
  if (!step || !area) return null;
  const fringe = fringeOf(photo, step);
  const decontaminate = fringe ? Number(step.values[fringe]) || 0 : 0;
  return {
    ...underMask(photo, step.id),
    area: { ...area, ...(decontaminate ? { decontaminate } : {}) },
  };
}

/** An edit of the edge of `refineDoc`'s selection as one of the mask it is of. */
export function refineMask(
  photo: PhotoDocument,
  {
    id,
    picked,
  }: { id: string; picked?: Pick<MaskRow, 'path' | 'role'> | null },
  make: (doc: PhotoDocument) => Edit<unknown> | null,
  label = 'Refine mask edge',
): Edit<string> | null {
  const mask = openMask(photo, id);
  const step = mask && stepIn(photo, mask.stepId);
  const doc = refineDoc(photo, id, picked);
  const edit = doc && make(doc);
  if (!mask || !step || !edit?.area) return null;
  const { decontaminate = 0, ...area } = edit.area;
  // Of a picture, the edge is found again in what it is of.
  const own =
    looksIn(photo, step) === 'layer' ? maskOnLayer(photo, step, area) : area;
  const next = withRefined(mask, picked, own);
  const fringe = fringeOf(photo, step);
  const made =
    next &&
    maskEdit(photo, next, label, {
      ...(edit.key ? { key: `mask:${edit.key}` } : {}),
      ...(fringe && (decontaminate || step.values[fringe])
        ? { more: { [fringe]: decontaminate } }
        : {}),
    });
  return made;
}

/**
 * `refineMask` with the edge it comes to drawn and kept at once
 * (`keepEdgesFlow`): what an agent does in one call, where a hand's edge is
 * drawn as it rests.
 */
export async function refineMaskFlow(
  photo: PhotoDocument,
  at: { id: string; picked?: Pick<MaskRow, 'path' | 'role'> | null },
  make: (doc: PhotoDocument) => Edit<unknown> | null,
  ports: Drawing,
): Promise<Flow<string>> {
  const refined = (now: PhotoDocument) => {
    const edit = refineMask(now, at, make);
    return edit && { edit, photo: { ...now, steps: edit.steps } };
  };
  const made = refined(photo);
  if (!made) return { problem: 'nothing' };
  const kept = await keepEdgesFlow(made.photo, at.id, ports);
  // Nothing inside it now, or nothing to keep: drawn from its values.
  if ('problem' in kept) {
    return { make: (now) => refineMask(now, at, make), assets: [] };
  }
  return {
    ...kept,
    still: (now) => {
      const then = refined(now);
      return !!then && (kept.still?.(then.photo) ?? true);
    },
    make: (now, others) => {
      const then = refined(now);
      const edit = then && kept.make(then.photo, others);
      return edit && { ...edit, label: then.edit.label };
    },
  };
}

/** The assets a selection made a mask holds: let go of when it isn't made. */
export const maskAssets = (mask: AreaMask): string[] =>
  mask.kind === 'pixels'
    ? [mask.assetId]
    : mask.kind === 'area'
      ? areaAssets(mask.area)
      : [];

export type { Prepared };
