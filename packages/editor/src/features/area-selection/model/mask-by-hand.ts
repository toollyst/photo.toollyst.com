import {
  askedOfRow,
  askedWith,
  changeMask,
  type Edit,
  emptied,
  type Flow,
  isFlowProblem,
  isStepLocked,
  type LookIn,
  linkMask,
  type MaskNow,
  type MaskRow,
  type MaskStroke,
  maskArea,
  maskMoved,
  maskPartFlow,
  maskRows,
  PART_LABELS,
  type RowChange,
  refindFlow,
  rowAt,
  selectionPartFlow,
  selectMask,
  selectMaskFlow,
  withoutRow,
  withPart,
  withRow,
  withStroke,
} from '@photo/doc';
import {
  type Affine,
  type AreaOp,
  type AreaShape,
  strokesLook,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import {
  addPiece,
  dropPieces,
  heldTool,
  useTools,
} from '../../../shared/tools';
import { making, sayNotDone } from '../lib/making';
import { findFlow, sayNone, useFinding } from './find';
import { maskHeld, maskOfLayer, type RowAt, setMaskHold } from './mask-hold';
import { layerStep, lookInOf } from './mask-look';
import { startNow, startOf } from './mask-start';
import type { Thing } from './things';

/*
 * What a hand does to a layer's mask: a stroke, a part drawn, found or
 * taken out, how one is combined. Each is one undo of that layer's mask
 * alone; nothing else of the photo changes, the selection neither. The same
 * changes an agent makes (`changeMask`, `maskPartFlow`).
 */

/** The tool a mask is changed with. */
export const MASK_TOOL = 'mask';

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const NOTHING = msg('Nothing changed');

/** Whether the layer can't be changed, which is said. */
function isHeld(photo: Photo, id: string): boolean {
  const step = layerStep(photo, id);
  if (step && !isStepLocked(photo, step)) return false;
  sayNotDone({
    title: NOTHING,
    description: msg('This layer is locked. Unlock it first.'),
  });
  return true;
}

type How = {
  /** Names a drag of a value: all of it is one undo. */
  press?: string;
};

/** Makes a change of a layer's mask: one undo of its own, or its drag's. Null when nothing changed. */
function change(
  photoId: string,
  id: string,
  how: (mask: MaskNow) => MaskNow | null,
  label: string,
  { press }: How = {},
): string | null {
  const photo = photoOf(photoId);
  if (!photo || isHeld(photo, id)) return null;
  const made = usePhotoStore.getState().edit(photoId, (now) => {
    const edit = changeMask(now, id, how, label, {
      start: startNow(photoId, id),
    });
    return edit && inUndo(edit, press);
  });
  if (made === undefined) return null;
  follows(photoId, id, made);
  return made;
}

/** An edit as an undo of its own, or, of a drag (`press`), as all of that is. */
const inUndo = <R>(edit: Edit<R>, press?: string): Edit<R> => ({
  ...edit,
  key: `mask:${press ?? crypto.randomUUID()}`,
  ...(press ? { mergeAnyTime: true } : {}),
});

/** A blur's mask is its new layer's from its first part on: the hold goes along. */
function follows(photoId: string, id: string, now: string) {
  const hold = maskHeld(photoId);
  if (hold?.id === id && now !== id) setMaskHold({ id: now });
}

/** Says the mask starts from something that couldn't be drawn. */
const sayFailed = (error: unknown) => {
  console.warn(error);
  toast.add({
    type: 'error',
    title: translate('The mask couldn’t be drawn.'),
    description: translate('Try again.'),
  });
};

/** Does a change once what the mask starts from is there: at once for any but a model's cutout. */
async function started(
  photoId: string,
  id: string,
  make: () => unknown,
): Promise<void> {
  const start = startOf(photoId, id);
  if (!start || startNow(photoId, id)) {
    make();
    return;
  }
  await making(msg('Making the mask…'), async () => {
    await start;
    make();
    return null;
  });
}

/* ---------- strokes ---------- */

const PAINT = msg('Paint mask');

const paintOn = (photoId: string, id: string, stroke: MaskStroke) => {
  const row = maskHeld(photoId)?.row;
  return change(
    photoId,
    id,
    (mask) => {
      const on = row && rowAt(mask, row);
      return withStroke(mask, stroke, on?.role === 'brush' ? on : undefined);
    },
    PAINT,
  );
};

/** The photos whose strokes wait for what the mask starts from. */
const waiting = new Set<string>();

const waits = (photoId: string) =>
  heldTool(photoId) === MASK_TOOL
    ? ((useTools.getState().hands[photoId]?.pieces ??
        []) as readonly MaskStroke[])
    : [];

/**
 * Puts strokes on a layer's mask once what it starts from is there, in the
 * order they were painted, each its own undo: of other values of the layer
 * by then, once that is drawn.
 */
async function paintAll(
  photoId: string,
  id: string,
  strokes: () => readonly MaskStroke[],
) {
  while (strokes().length) {
    const start = startOf(photoId, id);
    if (start) await start;
    if (startOf(photoId, id) && !startNow(photoId, id)) continue;
    const all = strokes();
    for (const stroke of all) paintOn(photoId, id, stroke);
    return;
  }
}

/** One stroke on the mask held: at once, or, on a model's cutout, once what it cuts by is there, with those painted meanwhile. */
export function paintMask(photoId: string, stroke: MaskStroke) {
  const hold = maskHeld(photoId);
  const photo = photoOf(photoId);
  if (!hold || !photo) return;
  const { id } = hold;
  const start = startOf(photoId, id);
  if (!waits(photoId).length && (!start || startNow(photoId, id))) {
    paintOn(photoId, id, stroke);
    return;
  }
  if (isHeld(photo, id)) return;
  addPiece(photoId, stroke);
  if (waiting.has(photoId)) return;
  waiting.add(photoId);
  const mine = () => {
    const strokes = waits(photoId);
    return maskHeld(photoId)?.id === id ? strokes : [];
  };
  paintAll(photoId, id, () => {
    const strokes = mine();
    return strokes;
  })
    .then(() => {
      if (mine().length) dropPieces(photoId);
    }, sayFailed)
    .finally(() => waiting.delete(photoId));
}

/** The strokes that still wait as the tool is put down, or another photo is opened: on the mask all the same. */
export function finishMask(
  photoId: string,
  id: string,
  strokes: readonly unknown[],
) {
  paintAll(photoId, id, () => strokes as readonly MaskStroke[]).catch(
    sayFailed,
  );
}

/* ---------- parts ---------- */

/** The last part of a mask: what was just put in. */
function lastRow(photoId: string, id: string): RowAt | null {
  const photo = photoOf(photoId);
  const mask = photo && maskOfLayer(photo, id);
  const row = mask && maskRows(mask).at(-1);
  return row ? { path: row.path, role: row.role } : null;
}

/** Kinds with handles on the photo: they are picked as they are put in, to go on with. */
const HANDLED: ReadonlySet<AreaShape['kind']> = new Set([
  'linear',
  'radial',
  'rect',
  'ellipse',
]);

/** A part was put in the mask held: what comes next is told by what it is. */
function putIn(photoId: string, id: string, shape?: AreaShape) {
  const hold = maskHeld(photoId);
  if (!hold) return;
  setMaskHold({
    row: shape && HANDLED.has(shape.kind) ? lastRow(photoId, id) : null,
    put: hold.put + 1,
  });
}

/** Puts a shape drawn by hand in the mask held, as it is combined there. */
export async function addMaskShape(
  photoId: string,
  shape: AreaShape,
  op: AreaOp = maskHeld(photoId)?.op ?? 'add',
) {
  const hold = maskHeld(photoId);
  if (!hold) return;
  const { id } = hold;
  await started(photoId, id, () => {
    const now = change(
      photoId,
      id,
      (mask) => withPart(mask, op, shape),
      PART_LABELS[op],
    );
    if (now) putIn(photoId, now, shape);
  });
}

/** Commits a flow of a mask's own undo; whose mask it is on then, or null. */
function commitPart(
  photoId: string,
  id: string,
  flow: Flow<string>,
): string | null {
  const outcome = commitFlow(
    photoId,
    isFlowProblem(flow)
      ? flow
      : {
          ...flow,
          make: (now, others) => {
            const edit = flow.make(now, others);
            return edit && inUndo(edit);
          },
        },
  );
  if (!outcome.done) return null;
  follows(photoId, id, outcome.result);
  return outcome.result;
}

/** Has another look, in what the layer isn't looked for in by itself. */
function offerOther(photoId: string, thing: Thing, shape: AreaShape) {
  const photo = photoOf(photoId);
  const hold = maskHeld(photoId);
  const now = photo && hold && lookInOf(photo, hold.id);
  if (!now) return undefined;
  const other: LookIn = now === 'layer' ? 'under' : 'layer';
  return {
    children: translate(
      other === 'under' ? 'Look in the photo under it' : 'Look in this picture',
    ),
    onClick: () => {
      setMaskHold({ lookIn: other });
      void findMaskPart(photoId, thing, shape);
    },
  };
}

/** The last part looked for on each photo: what is asked for while it is still looked for waits its turn, as every one of them is put in. */
const sought = new Map<string, Promise<unknown>>();

const isLooking = (photoId: string) => {
  const { now } = useFinding.getState();
  return (
    now?.photoId === photoId &&
    (now.stage === 'finding' || now.stage === 'waiting')
  );
};

/** How a part is put in the mask held. */
type PutHow = {
  /** In place of what the mask says. */
  op?: AreaOp;
  /** In place of one more part, by the photo as it is by then; null: one more. */
  instead?: (photo: Photo) => Promise<Flow<string>> | null;
};

/** Finds something for the mask held, and puts it in as one part. True once it is. */
export async function findMaskPart(
  photoId: string,
  thing: Thing,
  shape: AreaShape | ((photo: Photo) => Promise<AreaShape | null>),
  how: PutHow = {},
): Promise<boolean> {
  const hold = maskHeld(photoId);
  const photo = photoOf(photoId);
  if (!hold || !photo || isHeld(photo, hold.id)) return false;
  const { taken } = hold;
  const op = how.op ?? hold.op;
  const before = isLooking(photoId) ? sought.get(photoId) : undefined;
  const made = (async () => {
    await before;
    const now = maskHeld(photoId);
    return (
      now?.taken === taken &&
      findPart(photoId, now.id, thing, shape, { ...how, op })
    );
  })();
  sought.set(
    photoId,
    made.catch(() => undefined),
  );
  return made;
}

async function findPart(
  photoId: string,
  id: string,
  thing: Thing,
  shape: AreaShape | ((photo: Photo) => Promise<AreaShape | null>),
  { op, instead }: PutHow & { op: AreaOp },
): Promise<boolean> {
  let asked: AreaShape | null = typeof shape === 'function' ? null : shape;
  const made = await findFlow(
    photoId,
    thing,
    async (now): Promise<Flow<string>> => {
      const other = instead?.(now);
      if (other) return other;
      if (typeof shape === 'function') asked = await shape(now);
      if (!asked) return { problem: 'empty' };
      const lookIn = lookInOf(now, id) ?? undefined;
      return maskPartFlow(
        now,
        { id, op, shape: asked, lookIn },
        photoPorts(photoId),
      );
    },
    (flow) => {
      if (isFlowProblem(flow)) {
        sayNone(thing, false, asked && offerOther(photoId, thing, asked));
        return null;
      }
      return commitPart(photoId, id, flow);
    },
  );
  if (made && asked) putIn(photoId, made, asked);
  return !!made;
}

/** Puts what is selected in the mask held. */
export async function addSelectionToMask(photoId: string, op?: AreaOp) {
  const hold = maskHeld(photoId);
  const photo = photoOf(photoId);
  if (!hold || !photo?.area || isHeld(photo, hold.id)) return;
  const { id } = hold;
  await making(msg('Making the mask…'), async () => {
    const flow = await selectionPartFlow(
      photo,
      { id, op: op ?? hold.op },
      photoPorts(photoId),
    );
    if (isFlowProblem(flow)) {
      return { outcome: { done: false, problem: { problem: 'empty' } } };
    }
    const made = commitPart(photoId, id, flow);
    if (made) putIn(photoId, made);
    return null;
  });
}

/** Changes how a part is combined, whether it is on, or its shape (`RowChange`). */
export const changeMaskRow = (
  photoId: string,
  row: RowAt,
  what: RowChange,
  how?: How,
) => {
  const hold = maskHeld(photoId);
  return (
    !!hold &&
    change(
      photoId,
      hold.id,
      (mask) => withRow(mask, row, what),
      msg('Change mask'),
      how,
    ) !== null
  );
};

/**
 * Puts the mask, or the part picked, `by` a map of 0–1 of the picture from
 * where it was (`from`, as a drag began): what it masks stays.
 */
export const moveMask = (
  photoId: string,
  from: MaskNow,
  by: Affine,
  how?: How,
): boolean => {
  const hold = maskHeld(photoId);
  return (
    !!hold &&
    change(
      photoId,
      hold.id,
      () => maskMoved(from, by, hold.row),
      msg('Move mask'),
      how,
    ) !== null
  );
};

/** Lets a mask go of its layer, to stay as that moves, or ties them again. */
export function tieMask(photoId: string, id: string, stays: boolean): boolean {
  const photo = photoOf(photoId);
  if (!photo || isHeld(photo, id)) return false;
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (now) => linkMask(now, id, stays)) !== undefined
  );
}

/** Takes a part out: the last one gone, there is no mask, or a cutout keeps all of the photo. */
export function removeMaskRow(photoId: string, row: RowAt): boolean {
  const hold = maskHeld(photoId);
  if (!hold) return false;
  const done =
    change(
      photoId,
      hold.id,
      (mask) => withoutRow(mask, row),
      msg('Remove from mask'),
    ) !== null;
  if (done) setMaskHold({ row: null });
  return done;
}

const lookOf = (row: MaskRow | undefined, values: Record<string, unknown>) => {
  const asked = row && askedOfRow(row);
  return asked && askedWith(asked, values);
};

/** Changes values a part was found by as they are dragged: it is found as it goes, and kept once it is let go (`findRowAgain`). */
export const changeFoundRow = (
  photoId: string,
  row: RowAt,
  values: Record<string, unknown>,
  press: string,
) => {
  const hold = maskHeld(photoId);
  return (
    !!hold &&
    change(
      photoId,
      hold.id,
      (mask) => {
        const shape = lookOf(rowAt(mask, row), values);
        return shape ? withRow(mask, row, { shape }) : null;
      },
      msg('Change mask'),
      { press },
    ) !== null
  );
};

/** Finds a part again in the picture as it is now, with other values where they are given; `press`: in the undo of that drag. */
export async function findRowAgain(
  photoId: string,
  thing: Thing,
  row: RowAt,
  { values, press }: { values?: Record<string, unknown>; press?: string } = {},
): Promise<void> {
  const hold = maskHeld(photoId);
  const photo = photoOf(photoId);
  if (!hold || !photo || isHeld(photo, hold.id)) return;
  const { id } = hold;
  await findFlow(
    photoId,
    thing,
    (now) => refindFlow(now, { id, row, values }, photoPorts(photoId)),
    (flow) => {
      if (isFlowProblem(flow)) {
        // What was tried of it goes back to what there was.
        if (press)
          usePhotoStore.getState().forgetEdit(photoId, `mask:${press}`);
        sayNone(thing);
        return;
      }
      commitFlow(photoId, {
        ...flow,
        make: (now, others) => {
          const edit = flow.make(now, others);
          return edit && inUndo(edit, press);
        },
      });
    },
  );
}

/* ---------- all of it ---------- */

/** Turns what shows round. */
export const invertMask = (photoId: string) =>
  wholeMask(
    photoId,
    (mask) => ({ ...mask, invert: !mask.invert }),
    'Invert mask',
  );

/** The mask's own soft edge, % of the shorter side. */
export const featherMask = (photoId: string, feather: number, press?: string) =>
  wholeMask(photoId, (mask) => ({ ...mask, feather }), 'Feather mask', press);

/** How much of what the mask hides it does hide, %. */
export const thinMask = (photoId: string, density: number, press?: string) =>
  wholeMask(photoId, (mask) => ({ ...mask, density }), 'Mask density', press);

/** Takes a layer's mask off it; a cutout keeps all of the photo then. */
export const removeMask = (photoId: string) =>
  wholeMask(photoId, emptied, 'Remove mask');

function wholeMask(
  photoId: string,
  how: (mask: MaskNow) => MaskNow,
  label: string,
  press?: string,
) {
  const hold = maskHeld(photoId);
  if (!hold) return;
  const { id } = hold;
  void started(photoId, id, () => {
    change(photoId, id, how, label, { press });
    if (label === 'Remove mask') setMaskHold({ row: null });
  });
}

/** Switches a layer's whole mask off, or on again: it is kept. */
export function switchMask(photoId: string, id: string) {
  const photo = photoOf(photoId);
  const mask = photo && maskOfLayer(photo, id);
  if (mask?.is !== 'parts' || mask.place === 'keep') return;
  change(
    photoId,
    id,
    (now) => ({ ...now, off: !now.off }),
    mask.off ? 'Turn mask on' : 'Turn mask off',
  );
}

/** Selects what a layer's mask shows. A model's cutout is drawn first. */
export async function maskToSelection(photoId: string, id: string) {
  const start = startOf(photoId, id);
  const photo = usePhotoStore.getState().photos[photoId];
  const mask = photo && maskOfLayer(photo, id);
  const area = mask && maskArea(mask);
  await making(msg('Making the mask…'), async () => {
    if (area && strokesLook(area)) {
      commitFlow(photoId, await selectMaskFlow(photo, id, photoPorts(photoId)));
      return null;
    }
    const from = start && (await start);
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => selectMask(photo, id, from));
    return null;
  });
}
