import {
  type Area,
  type AreaModify,
  type AreaPart,
  type AreaShape,
  areaAssets,
  changeLooks,
  isAreaKept,
  isFindable,
  normalizeAreaShape,
  type Sampled,
} from '@photo/engine';

import {
  type AreaMask,
  areaJob,
  areaLooks,
  areaMaskFor,
  simpleAreaMask,
} from './area';
import { areaBox } from './area-box';
import { drawnArea, drawnAs, isDrawn } from './area-drawn';
import type { PhotoDocument, Step } from './document';
import { isPicture, isThing } from './draws';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts, Prepared } from './flows';
import { askedShape } from './found-shape';
import {
  contentOf,
  type MaskNow,
  type MaskRow,
  maskEdit,
  maskNow,
  maskRows,
  rowAt,
  withDrawn,
  withPart,
  withRow,
} from './mask-parts';
import { foundIn } from './pick';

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
  const { area: _, ...rest } = photo;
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

/**
 * A part found and put at the end of a layer's mask, combined as `op`
 * shows; `empty` when nothing of it is there. The result is the masked
 * step's id.
 */
export async function maskPartFlow(
  photo: PhotoDocument,
  {
    id,
    op,
    shape,
    lookIn,
  }: { id: string; op: AreaPart['op']; shape: AreaShape; lookIn?: LookIn },
  ports: Pick<PhotoPorts, 'maskAsset' | 'answer'>,
): Promise<Flow<string>> {
  const mask = openMask(photo, id);
  const step = mask && stepIn(photo, mask.stepId);
  if (!mask || !step) return { problem: 'nothing' };
  const made = isFindable(shape)
    ? await findForMask(
        photo,
        step.id,
        shape,
        lookIn ?? looksIn(photo, step),
        ports,
      )
    : { shape, asked: shape, assets: [] };
  if (!made) return { problem: 'empty' };
  return guarded(
    photo,
    { also: readsOf(step.id, made.asked) },
    (now) => {
      const then = openMask(now, id);
      return then && maskEdit(now, withPart(then, op, made.shape), LABELS[op]);
    },
    made.assets,
  );
}

const LABELS: Record<AreaPart['op'], string> = {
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

/** A mask with an edge's row as another shape. */
const withEdge = (mask: MaskNow, row: MaskRow, shape: AreaShape) =>
  withRow(mask, row, { shape });

/** The assets a selection made a mask holds: let go of when it isn't made. */
export const maskAssets = (mask: AreaMask): string[] =>
  mask.kind === 'pixels'
    ? [mask.assetId]
    : mask.kind === 'area'
      ? areaAssets(mask.area)
      : [];

export type { Prepared };
