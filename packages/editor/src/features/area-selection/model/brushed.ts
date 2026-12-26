import {
  askedOfRow,
  brushArea,
  brushFlow,
  isFlowProblem,
  type MaskRow,
  maskRows,
  refindFlow,
  type SelectBrush,
  strokeGround as selectionGround,
} from '@photo/doc';
import {
  type Area,
  type AreaOp,
  type AreaShape,
  isOver,
  type Stroke,
} from '@photo/engine';

import { areaRubbed, photoPorts, usePhotoStore } from '../../../entities/photo';
import { heldTool } from '../../../shared/tools';
import { pickByHand } from './by-hand';
import { findFlow } from './find';
import { findMaskPart, paintMask } from './mask-by-hand';
import { maskHeld, maskOfLayer } from './mask-hold';
import type { Thing } from './things';

/*
 * What a brush that selects does to the selection, or, while a layer's mask
 * is changed, to that: stroke by stroke, each an undo of its own. The tools
 * know nothing of which it is.
 */

/** What is looked for as a stroke is found: a thing by its model, edges by none (as a color is). */
const FINDS = { quick: 'color', object: 'object' } as const satisfies Record<
  Exclude<SelectBrush, 'paint'>,
  Thing
>;

type Finding = keyof typeof FINDS;

const opOf = ({ erase }: Stroke): AreaOp => (erase ? 'subtract' : 'add');

/** The last part of the mask held, where strokes of a brush go on in it: found by the same one, and put in as they are. */
function goesOnIn(
  photoId: string,
  brush: Finding,
  op: AreaOp,
): { id: string; row: MaskRow; strokes: Stroke[] } | null {
  const hold = maskHeld(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  const mask = hold && photo && maskOfLayer(photo, hold.id);
  const row = mask && maskRows(mask).at(-1);
  const asked = row?.role === 'part' && !row.off ? askedOfRow(row) : null;
  return hold &&
    row?.op === op &&
    asked?.kind === brush &&
    isOver<AreaShape>(asked)
    ? { id: hold.id, row, strokes: asked.strokes }
    : null;
}

/** What a stroke painted next goes on: what is selected but for the strokes it goes on after, and those. Null where it changes nothing. */
export function strokeGround(
  photoId: string,
  stroke: Stroke,
): { under: Area | null; strokes: Stroke[] } | null {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  if (!maskHeld(photoId)) {
    return selectionGround(photo, { brush: 'quick', strokes: [stroke] });
  }
  // A part of a mask is found on its own, whatever it is taken from.
  const on = goesOnIn(photoId, 'quick', opOf(stroke));
  return { under: null, strokes: on?.strokes ?? [] };
}

/** A stroke found for the mask held: in the part the ones before it made, or as one more. */
async function findInMask(photoId: string, brush: Finding, stroke: Stroke) {
  const op = opOf(stroke);
  const added = { ...stroke, erase: false };
  const alone = { kind: brush, strokes: [added], over: true };
  await findMaskPart(photoId, FINDS[brush], alone as unknown as AreaShape, {
    op,
    instead: (photo) => {
      const on = goesOnIn(photoId, brush, op);
      if (!on) return null;
      const { id, row, strokes } = on;
      return refindFlow(
        photo,
        { id, row, values: { strokes: [...strokes, added] } },
        photoPorts(photoId),
      );
    },
  });
}

/** The last stroke that waits for its thing on each photo: those painted meanwhile come after it. */
const sought = new Map<string, Promise<unknown>>();

/** Selects the thing under a stroke, once it is found. */
async function findUnder(photoId: string, stroke: Stroke) {
  const brushed = { brush: 'object', strokes: [stroke] } as const;
  const tool = heldTool(photoId);
  const before = sought.get(photoId);
  const made = (async () => {
    await before;
    // Put down meanwhile, what was painted goes with it.
    if (heldTool(photoId) !== tool || maskHeld(photoId)) return;
    await findFlow(
      photoId,
      FINDS.object,
      (photo) => brushFlow(photo, brushed, photoPorts(photoId)),
      (flow) => !isFlowProblem(flow) && pickByHand(photoId, flow.make),
    );
  })();
  sought.set(photoId, made);
  await made.finally(() => {
    if (sought.get(photoId) === made) sought.delete(photoId);
  });
}

/**
 * Puts a stroke of a brush on the selection, or on the mask held: spread to
 * the edges of what it is on (`quick`), as it is (`paint`), or for the thing
 * under it (`object`), found by its model first. Resolves once it is there,
 * or nothing was made of it.
 */
export async function brushSelection(
  photoId: string,
  brush: SelectBrush,
  stroke: Stroke,
  /** What it takes, when it was found while it was under the hand. */
  found?: Parameters<typeof areaRubbed>[1],
): Promise<void> {
  if (maskHeld(photoId)) {
    if (brush !== 'paint') return findInMask(photoId, brush, stroke);
    const { size, points, soft, erase: hide } = stroke;
    paintMask(photoId, { size, points, ...(soft ? { soft } : {}), hide });
    return;
  }
  if (brush === 'object') return findUnder(photoId, stroke);
  const made = pickByHand(photoId, (photo) =>
    brushArea(photo, { brush, strokes: [stroke] }),
  );
  if (made && found) areaRubbed(photoId, found);
}
